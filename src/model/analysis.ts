// From the water and the mosquitoes to the zone summary: weeks and levels, per-zone figures, exposed places, priority.
// BRIEF.md section 4 "Levels", "Per zone", "Exposed places" and "Priority".
import { addDays, epiWeek, weekStart } from "./calendar";
import { computeExposure, mosquitoStartDay } from "./exposure";
import type { MosquitoSeason } from "./mosquito";
import { referenceWeight } from "./places";
import { buildAction, buildReasons } from "./texts";
import { cellOf } from "./terrain";
import { PUDDLE_M } from "./water";
import { districtAt, LEVEL_ORDER, levelOf, type ZoneGeometry } from "./zones";
import type {
  District,
  ExposedPlace,
  Level,
  Place,
  Pump,
  Report,
  SeasonResult,
  TerrainGrid,
  WeekSummary,
  ZoneSummary,
} from "./types";

export const VISIBLE_WEEKS_BACK_DAYS = 54;
export const VISIBLE_DAYS_BACK = 14;
/** The analysis window runs from today - 48 days to the last forecast day. */
export const ANALYSIS_DAYS_BACK = 48;
/** Weight of each kind of container in a zone's priority and in the count of zones with many mosquitoes. */
export const CONTAINER_WEIGHT = { bucket: 1, tire: 2, tank: 3, other: 1 } as const;

const round2 = (v: number): number => Math.round(v * 100) / 100;
const round1 = (v: number): number => Math.round(v * 10) / 10;

export interface Weeks {
  /** Visible weeks, oldest first. */
  list: WeekSummary[];
  /** For each visible week, the indices of its simulated days. */
  days: number[][];
}

/** Weeks whose first simulated day falls between today - 54 and the last forecast day. Weeks at the edges can be partial. */
export function visibleWeeks(dates: string[], today: string): Weeks {
  const from = addDays(today, -VISIBLE_WEEKS_BACK_DAYS);
  const last = dates[dates.length - 1];
  const byStart = new Map<string, number[]>();
  dates.forEach((date, i) => {
    const start = weekStart(date);
    const list = byStart.get(start);
    if (list) list.push(i);
    else byStart.set(start, [i]);
  });
  const list: WeekSummary[] = [];
  const days: number[][] = [];
  const currentStart = weekStart(today);
  for (const [start, indices] of [...byStart.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const first = dates[indices[0]];
    if (first < from || first > last) continue;
    const ew = epiWeek(start);
    list.push({ start, end: addDays(start, 6), year: ew.year, week: ew.week, forecast: start > today, current: start === currentStart });
    days.push(indices);
  }
  return { list, days };
}

export interface ZoneAnalysisInput {
  terrain: TerrainGrid;
  zones: ZoneGeometry[];
  zoneOfCell: Int16Array;
  today: string;
  todayIndex: number;
  season: SeasonResult;
  mosquito: MosquitoSeason;
  p95: number;
  weeks: Weeks;
  places: Place[];
  pumps: Pump[];
  districts: District[];
  reports: Report[];
}

export interface ZoneAnalysis {
  zones: ZoneSummary[];
  /** All exposed places of the block. */
  exposed: ExposedPlace[];
  /** Index of the first day the mosquito test of exposure applies, or null. */
  mosquitoFrom: number | null;
}

/**
 * "Deepest water" of a zone: sort its N non-river values from shallow to deep and take the value at position floor(0.98 x N) - 1,
 * counting from 0 (one cell alone can be a hole in the terrain). The array is a scratch copy owned by the caller.
 */
function deepestOf(values: Float32Array): number {
  values.sort();
  return values[Math.max(0, Math.floor(0.98 * values.length) - 1)];
}
/** Whole-zone figures, then priority. */
export function analyzeZones(input: ZoneAnalysisInput): ZoneAnalysis {
  const { terrain, zones, season, mosquito, today, todayIndex, weeks } = input;
  const days = season.dates.length;
  const lastDay = days - 1;
  const zoneCount = zones.length;
  const area = terrain.cellMeters[0] * terrain.cellMeters[1];
  const hectaresPerCell = area / 10_000;
  const visibleFrom = Math.max(0, todayIndex - VISIBLE_DAYS_BACK);
  const windowFrom = Math.max(0, todayIndex - ANALYSIS_DAYS_BACK);
  const zoneId = (cell: number): string | null => {
    const i = input.zoneOfCell[cell];
    return i >= 0 ? zones[i].id : null;
  };

  // ---- mosquitoes by zone and day, then by zone and week
  const zoneRisk: Float64Array[] = [];
  const zoneRisk7: Float64Array[] = [];
  for (let d = 0; d < days; d++) {
    const r = new Float64Array(zoneCount);
    const r7 = new Float64Array(zoneCount);
    for (let z = 0; z < zoneCount; z++) {
      let a = 0;
      let b = 0;
      for (const q of zones[z].cells) {
        a += mosquito.risk[d][q];
        b += mosquito.risk7[d][q];
      }
      r[z] = a;
      r7[z] = b;
    }
    zoneRisk.push(r);
    zoneRisk7.push(r7);
  }
  const weekValue: Float64Array[] = weeks.days.map((indices) => {
    const v = new Float64Array(zoneCount);
    for (const d of indices) for (let z = 0; z < zoneCount; z++) v[z] += zoneRisk[d][z];
    return v;
  });
  let highest = 0;
  for (const v of weekValue) for (let z = 0; z < zoneCount; z++) if (v[z] > highest) highest = v[z];
  const weekNorm: number[][] = weekValue.map((v) => Array.from(v, (x) => (highest > 0 ? round2(x / highest) : 0)));

  // ---- current week and the next 2
  const currentStart = weekStart(today);
  const alertStarts = [currentStart, addDays(currentStart, 7), addDays(currentStart, 14)];
  const alertWeeks = alertStarts.map((s) => weeks.list.findIndex((w) => w.start === s)).filter((i) => i >= 0);
  const currentWeek = weeks.list.findIndex((w) => w.start === currentStart);

  // ---- exposure
  const mosquitoFrom = mosquitoStartDay(mosquito.city7, windowFrom, lastDay);
  const exposed = computeExposure({
    terrain,
    season,
    risk7: mosquito.risk7,
    p95: input.p95,
    todayIndex,
    mosquitoFrom,
    places: input.places,
    reports: input.reports,
    zoneOfCell: zoneId,
  });

  // ---- reports and containers per zone
  const reportsByZone = new Map<string, Report[]>();
  for (const r of input.reports) {
    const cell = cellOf(terrain, r.lat, r.lon);
    if (cell < 0) continue;
    const id = zoneId(cell);
    if (!id) continue;
    const list = reportsByZone.get(id);
    if (list) list.push(r);
    else reportsByZone.set(id, [r]);
  }
  const recentFrom = addDays(today, -3);
  const containersFrom = addDays(today, -6);

  // ---- places inside each zone, for the reference place
  const placesByZone = new Map<string, Place[]>();
  for (const p of input.places) {
    const cell = cellOf(terrain, p.lat, p.lon);
    if (cell < 0) continue;
    const id = zoneId(cell);
    if (!id) continue;
    const list = placesByZone.get(id);
    if (list) list.push(p);
    else placesByZone.set(id, [p]);
  }

  // ---- pumps per zone
  const pumpsByZone = new Map<string, ZoneSummary["pumps"]>();
  for (const pump of input.pumps) {
    const cell = cellOf(terrain, pump.lat, pump.lon);
    if (cell < 0) continue;
    const id = zoneId(cell);
    if (!id) continue;
    const entry = { id: pump.id, name: pump.name, flowLps: pump.flowLps, assumed: pump.assumed, activeToday: today >= pump.from && (pump.to === null || today <= pump.to) };
    const list = pumpsByZone.get(id);
    if (list) list.push(entry);
    else pumpsByZone.set(id, [entry]);
  }

  const summaries: ZoneSummary[] = zones.map((zone, z) => {
    // ---- water by day
    let todayDeepest = 0;
    let next7 = 0;
    const hectaresByDay: number[] = [];
    const deepestByDay: number[] = [];
    const n = zone.landCells.length;
    const scratch = new Float32Array(n);
    for (let d = 0; d < days; d++) {
      let wet = 0;
      for (const q of zone.cells) if (season.endDepth[d][q] >= PUDDLE_M) wet++;
      zone.landCells.forEach((q, i) => {
        scratch[i] = season.maxDepth[d][q];
      });
      const deepest = deepestOf(scratch);
      if (d >= visibleFrom) {
        hectaresByDay.push(round2(wet * hectaresPerCell));
        deepestByDay.push(round1(deepest * 100));
      }
      if (d === todayIndex) todayDeepest = deepest * 100;
      if (d >= todayIndex && d <= Math.min(lastDay, todayIndex + 7) && deepest * 100 > next7) next7 = deepest * 100;
    }
    // days in a row: each cell's current run of days up to today with 2 cm or more, taken at the same position among the cells
    zone.landCells.forEach((q, i) => {
      let run = 0;
      for (let d = todayIndex; d >= 0 && season.endDepth[d][q] >= PUDDLE_M; d--) run++;
      scratch[i] = run;
    });
    const daysInARow = deepestOf(scratch);
    // ---- mosquitoes
    const mosquitoByWeek = weekNorm.map((w) => w[z]);
    const alertValue = alertWeeks.length > 0 ? Math.max(...alertWeeks.map((w) => weekNorm[w][z])) : 0;
    const mosquitoToday = currentWeek >= 0 ? weekNorm[currentWeek][z] : 0;
    let peakDay = -1;
    let peakValue = 0;
    for (let d = todayIndex; d <= lastDay; d++) {
      if (zoneRisk7[d][z] > peakValue) {
        peakValue = zoneRisk7[d][z];
        peakDay = d;
      }
    }

    // ---- places, reports
    const exposedHere = exposed.filter((p) => p.zone === zone.id);
    const people = exposedHere.reduce((s, p) => s + p.people, 0);
    const reports = reportsByZone.get(zone.id) ?? [];
    const recentReports = reports.filter((r) => r.type !== "dried" && r.date >= recentFrom && r.date <= today).length;
    const containerWeight = reports
      .filter((r) => r.type === "containers" && r.date >= containersFrom && r.date <= today)
      .reduce((s, r) => s + r.containers.reduce((t, c) => t + CONTAINER_WEIGHT[c], 0), 0);

    const here = placesByZone.get(zone.id) ?? [];
    let reference: Place | null = null;
    for (const p of here) {
      if (!reference || referenceWeight(p.people, p.digitsOnly) > referenceWeight(reference.people, reference.digitsOnly)) reference = p;
    }

    const alertLevel = levelOf(alertValue);
    const peakDate = peakDay >= 0 ? season.dates[peakDay] : null;
    const facts = {
      mosquito: alertValue,
      level: alertLevel,
      peakDate,
      today,
      deepestCmToday: round1(todayDeepest),
      deepestCmNext7: round1(next7),
      daysInARow,
      exposed: exposedHere,
      recentReports,
      containerWeight,
    };
    const A = next7;
    const score =
      3 * Math.min(alertValue, 1.5) +
      Math.min(A, 60) / 30 +
      Math.log10(1 + people) / 2 +
      0.3 * Math.min(recentReports, 5) +
      0.2 * Math.min(containerWeight, 10);

    return {
      id: zone.id,
      column: zone.column,
      row: zone.row,
      bounds: zone.bounds,
      center: zone.center,
      district: districtAt(input.districts, zone.center.lat, zone.center.lon),
      referencePlace: reference ? reference.shortName : null,
      hectaresByDay,
      deepestCmByDay: deepestByDay,
      deepestCmToday: round1(todayDeepest),
      deepestCmNext7: round1(next7),
      daysInARow,
      mosquitoByWeek,
      mosquitoToday,
      levelToday: levelOf(mosquitoToday),
      alert: { value: alertValue, level: alertLevel, peakDate },
      priority: { rank: 0, score: Math.round(score * 100) / 100, reasons: buildReasons(facts), action: buildAction(facts) },
      exposedPlaces: exposedHere,
      people,
      reportIds: reports.map((r) => r.id),
      pumps: pumpsByZone.get(zone.id) ?? [],
      containerWeight,
    };
  });

  // ---- rank: alert level first (every high zone above every medium one), then score within the level
  const order = [...summaries].sort((a, b) => {
    const dl = LEVEL_ORDER[b.alert.level as Level] - LEVEL_ORDER[a.alert.level as Level];
    if (dl !== 0) return dl;
    if (b.priority.score !== a.priority.score) return b.priority.score - a.priority.score;
    return a.id < b.id ? -1 : 1;
  });
  order.forEach((zone, i) => {
    zone.priority.rank = i + 1;
  });
  return { zones: summaries, exposed, mosquitoFrom };
}
