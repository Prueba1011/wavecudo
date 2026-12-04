// Daily figures for the timeline, the chart and the side panel, derived from an engine's water and the mosquito model.
import { CONTAINER_WEIGHT } from "@/model/analysis";
import { addDays, epiWeek } from "@/model/calendar";
import { standingHectares } from "@/model/replay2023";
import { buildZones, levelOf, zoneIndexByCell } from "@/model/zones";
import { cellOf } from "@/model/terrain";
import { PUDDLE_M } from "@/model/water";
import type { MosquitoSeason } from "@/model/mosquito";
import type { Report, SeasonResult, Summary, TerrainGrid, Validation2023, ValidationNow } from "@/model/types";

export interface DaySeries {
  /** Dates of the timeline, first to last. */
  dates: string[];
  /** Index of the first timeline date in the season's arrays. */
  from: number;
  /** Index of today (Now) or of the second-wave stop (2023) in the timeline. */
  stopIndex: number;
  rainMm: number[];
  /** Hectares with 2 cm of water or more at the end of the day. */
  wetHectares: number[];
  /** Hectares of standing water (2 cm or more and less water flowed out than the depth). */
  standingHectares: number[];
  /** Days of the longest puddle that ends on that day (the cell with the longest run of days at 2 cm or more). */
  longestPuddleDays: number[];
  /** Zones with many mosquitoes that day (Now only; zero in 2023, which has no zone summary). */
  manyZones: number[];
  /** City 7-day mosquito risk, as a share of its largest value in the timeline (0 to 1). */
  mosquitoShare: number[];
  /** Real dengue cases per day: the weekly count spread over the 7 days of its epidemiological week, or null. */
  cases: (number | null)[];
  /** Index (in the timeline) of the highest city mosquito risk from the stop onward (Now) or overall (2023), or -1. */
  mosquitoPeakIndex: number;
}

function casesByDay(dates: string[], year: number, weeks: number[], cases: (number | null)[]): (number | null)[] {
  const byWeek = new Map<number, number | null>();
  weeks.forEach((w, i) => byWeek.set(w, cases[i] ?? null));
  return dates.map((date) => {
    const ew = epiWeek(date);
    if (ew.year !== year) return null;
    const value = byWeek.get(ew.week);
    return typeof value === "number" ? Math.round((value / 7) * 100) / 100 : null;
  });
}

function wetAndPuddles(season: SeasonResult, hectaresPerCell: number): { wet: number[]; longest: number[] } {
  const cells = season.endDepth[0].length;
  const run = new Int32Array(cells);
  const wet: number[] = [];
  const longest: number[] = [];
  for (const end of season.endDepth) {
    let count = 0;
    let best = 0;
    for (let q = 0; q < cells; q++) {
      if (end[q] >= PUDDLE_M) {
        count++;
        run[q]++;
        if (run[q] > best) best = run[q];
      } else {
        run[q] = 0;
      }
    }
    wet.push(count * hectaresPerCell);
    longest.push(best);
  }
  return { wet, longest };
}

interface Common {
  terrain: TerrainGrid;
  season: SeasonResult;
  mosquito: MosquitoSeason;
  rainMm: number[];
  river: Uint8Array;
}

function build(common: Common, from: number, to: number, stopDate: string, cases: (n: string[]) => (number | null)[]): Omit<DaySeries, "manyZones"> {
  const { terrain, season, mosquito, rainMm } = common;
  const hectaresPerCell = (terrain.cellMeters[0] * terrain.cellMeters[1]) / 10_000;
  const { wet, longest } = wetAndPuddles(season, hectaresPerCell);
  const standing = standingHectares(season, terrain);
  const dates = season.dates.slice(from, to + 1);
  let maxCity = 0;
  for (let d = from; d <= to; d++) if (mosquito.city7[d] > maxCity) maxCity = mosquito.city7[d];
  const stopIndex = Math.max(0, dates.indexOf(stopDate));
  let peak = -1;
  for (let d = Math.max(from, from + stopIndex); d <= to; d++) {
    if (mosquito.city7[d] > 0 && (peak < 0 || mosquito.city7[d] > mosquito.city7[peak])) peak = d;
  }
  return {
    dates,
    from,
    stopIndex,
    rainMm: rainMm.slice(from, to + 1),
    wetHectares: wet.slice(from, to + 1),
    standingHectares: standing.slice(from, to + 1),
    longestPuddleDays: longest.slice(from, to + 1),
    mosquitoShare: Array.from(mosquito.city7.slice(from, to + 1), (v) => (maxCity > 0 ? v / maxCity : 0)),
    cases: cases(dates),
    mosquitoPeakIndex: peak >= 0 ? peak - from : -1,
  };
}

/** Zones with many mosquitoes per day: the zone's value for the calendar week the day falls in (as in the summary) at 0.5 or more, or a container weight of 3 or more in the 7 days up to the day. */
function manyZonesByDay(dates: string[], terrain: TerrainGrid, river: Uint8Array, summary: Summary, reports: Report[]): number[] {
  const zones = buildZones(terrain, river);
  const zoneOfCell = zoneIndexByCell(terrain, zones);
  const weights = CONTAINER_WEIGHT;
  const containers: { zone: number; date: string; weight: number }[] = [];
  for (const r of reports) {
    if (r.type !== "containers") continue;
    const cell = cellOf(terrain, r.lat, r.lon);
    if (cell < 0 || zoneOfCell[cell] < 0) continue;
    containers.push({ zone: zoneOfCell[cell], date: r.date, weight: r.containers.reduce((s, c) => s + weights[c], 0) });
  }
  const zoneIndex = new Map(zones.map((z, i) => [z.id, i]));
  const byId = summary.zones;
  return dates.map((date) => {
    const w = summary.weeks.findIndex((week) => date >= week.start && date <= week.end);
    const from = addDays(date, -6);
    const weight = new Map<number, number>();
    for (const c of containers) if (c.date >= from && c.date <= date) weight.set(c.zone, (weight.get(c.zone) ?? 0) + c.weight);
    let count = 0;
    for (const z of byId) {
      const value = w >= 0 ? z.mosquitoByWeek[w] : 0;
      const idx = zoneIndex.get(z.id);
      const heavy = idx !== undefined && (weight.get(idx) ?? 0) >= 3;
      if (levelOf(value) === "high" || heavy) count++;
    }
    return count;
  });
}

export interface NowSeriesInput extends Common {
  summary: Summary;
  reports: Report[];
  today: string;
  validation: ValidationNow;
  todayIndex: number;
}
export function nowSeries(input: NowSeriesInput): DaySeries {
  const last = input.season.dates.length - 1;
  const from = Math.max(0, input.todayIndex - 48);
  const base = build(input, from, last, input.today, (dates) =>
    casesByDay(dates, input.validation.dengue.year, input.validation.dengue.weeks, input.validation.dengue.departmentCases),
  );
  return { ...base, manyZones: manyZonesByDay(base.dates, input.terrain, input.river, input.summary, input.reports) };
}

export interface Series2023Input extends Common {
  validation: Validation2023;
  /** The second-wave stop: the model's warning date, plus three weeks ("three weeks later"). */
  warningDate: string;
}
export function series2023(input: Series2023Input): DaySeries {
  const dates = input.season.dates;
  const from = Math.max(0, dates.findIndex((d) => d >= "2023-03-01"));
  let to = dates.length - 1;
  while (to > 0 && dates[to] > "2023-06-30") to--;
  const stop = addDays(input.warningDate, 21);
  const base = build(input, from, to, stop, (days) => casesByDay(days, 2023, input.validation.dengue.weeks, input.validation.dengue.cases));
  return { ...base, manyZones: base.dates.map(() => 0) };
}
