// One calculation of a block: water (model alone and corrected by reports), mosquitoes, zones, measurement, summary.
// The same code runs on the server and, for the water and the mosquitoes, in the 3D page.
import { addDays, epiWeek } from "./calendar";
import { analyzeZones, ANALYSIS_DAYS_BACK, visibleWeeks, VISIBLE_DAYS_BACK } from "./analysis";
import { prepareReports } from "./corrections";
import { compressLayer, encodeLayer, mosquitoChar, waterChar } from "./layers";
import { basinAuc, countHits, longestRuns, pressWetNow } from "./measure";
import { caseDelayDays, percentile95, runMosquitoes, type MosquitoSeason } from "./mosquito";
import { analyzeReports, MAX_REPORTS } from "./reports-analysis";
import { runSeason } from "./sim-season";
import { cellOf, findRiver, smoothTerrain } from "./terrain";
import { buildZones, zoneIndexByCell } from "./zones";
import type {
  Basin,
  Bilingual,
  District,
  Place,
  Pump,
  Replay2023,
  SeasonResult,
  Report,
  Summary,
  TerrainGrid,
  ValidationNow,
  Weather,
} from "./types";

export const SUMMARY_VERSION = 1;

export interface BlockInputs {
  areaId: string;
  areaName: Bilingual;
  isMainBlock: boolean;
  terrain: TerrainGrid;
  weather: Weather;
  today: string;
  pumps: Pump[];
  places: Place[];
  basins: Basin[];
  districts: District[];
  reports: Report[];
  validationNow: ValidationNow;
  /** The stored 2023 result, or null when it does not apply or is not computed. */
  replay2023: Replay2023 | null;
  /** Who started the calculation, for the summary. */
  by: string;
  /** Water already computed (by an engine in the 3D page): the model-alone run and the run corrected by the reports. */
  water?: { alone: SeasonResult; corrected: SeasonResult };
  /** Progress, 0 to 1, for the status of a long run. */
  onProgress?: (fraction: number, label: string) => void;
}

function rainSource(weather: Weather): Bilingual {
  const when = weather.fetchedOn;
  switch (weather.origin) {
    case "live":
      return {
        es: `Open-Meteo, pronóstico en vivo (CC BY 4.0)${when ? `, consultado el ${when}` : ""}`,
        en: `Open-Meteo, live forecast (CC BY 4.0)${when ? `, fetched on ${when}` : ""}`,
      };
    case "saved":
      return {
        es: `Open-Meteo (CC BY 4.0), última respuesta guardada${when ? ` del ${when}` : ""}`,
        en: `Open-Meteo (CC BY 4.0), last saved response${when ? ` from ${when}` : ""}`,
      };
    default:
      return {
        es: `Open-Meteo (CC BY 4.0), copia de respaldo${when ? ` del ${when}` : ""}: el pronóstico en vivo no estaba disponible`,
        en: `Open-Meteo (CC BY 4.0), backup copy${when ? ` from ${when}` : ""}: the live forecast was not available`,
      };
  }
}

function sum(values: number[], from: number, to: number): number {
  let s = 0;
  for (let i = Math.max(0, from); i <= Math.min(values.length - 1, to); i++) s += values[i];
  return s;
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

/** The biggest two-day rain of the last 30 days up to today, with the press figure when the validation file gives one for those days. */
function findStorm(weather: Weather, todayIndex: number, validation: ValidationNow): Summary["rain"]["storm"] {
  let best = -1;
  let bestSum = 0;
  for (let d = Math.max(0, todayIndex - 30); d < todayIndex; d++) {
    const s = weather.rainMm[d] + weather.rainMm[d + 1];
    if (s > bestSum) {
      bestSum = s;
      best = d;
    }
  }
  if (best < 0 || bestSum < 10) return null;
  const from = weather.dates[best];
  const to = weather.dates[best + 1];
  let pressMm: number | null = null;
  const event = validation.flood.eventDate;
  const match = /(\d+(?:[.,]\d+)?)\s*mm/.exec(validation.flood.summaryEs);
  if (match && event >= from && event <= to) pressMm = Number(match[1].replace(",", "."));
  return { from, to, mm: round1(bestSum), pressMm };
}

/** The summary and the intermediate results the 3D page also needs. */
export interface BlockComputation {
  summary: Summary;
  alone: SeasonResult;
  corrected: SeasonResult;
  mosquito: MosquitoSeason;
  p95: number;
  todayIndex: number;
  river: Uint8Array;
}
export function runBlock(inputs: BlockInputs): Summary {
  return computeBlock(inputs).summary;
}
export function computeBlock(inputs: BlockInputs): BlockComputation {
  const started = Date.now();
  const { terrain, weather } = inputs;
  const progress = inputs.onProgress ?? (() => {});
  const dates = weather.dates;
  const lastDay = dates.length - 1;

  // "today" is the last date of the series at or before the Lima date
  let todayIndex = dates.length - 1;
  while (todayIndex > 0 && dates[todayIndex] > inputs.today) todayIndex--;
  const today = dates[todayIndex];

  const smooth = smoothTerrain(terrain);
  const river = findRiver(terrain);
  const zones = buildZones(terrain, river);
  const zoneOfCell = zoneIndexByCell(terrain, zones);
  const zoneIdOf = (cell: number): string | null => (zoneOfCell[cell] >= 0 ? zones[zoneOfCell[cell]].id : null);

  // ---- water: the model alone (pumps, no reports), then corrected by the reports
  const applicable = prepareReports(inputs.reports, terrain, dates);
  progress(0.02, "model alone");
  const alone =
    inputs.water?.alone ??
    runSeason({
    terrain,
    weather,
    pumps: inputs.pumps,
    reports: [],
    smooth,
    river,
    onDay: (d, n) => progress(0.02 + 0.3 * ((d + 1) / n), "model alone"),
  });
  const corrected =
    inputs.water?.corrected ??
    (applicable.length > 0
      ? runSeason({
          terrain,
          weather,
          pumps: inputs.pumps,
          reports: inputs.reports,
          smooth,
          river,
          onDay: (d, n) => progress(0.32 + 0.3 * ((d + 1) / n), "corrected by reports"),
        })
      : alone);

  // ---- mosquitoes
  progress(0.65, "mosquitoes");
  const mosquito = runMosquitoes(corrected.endDepth, river, weather.meanTemp);
  const p95 = percentile95(mosquito.risk7, todayIndex - ANALYSIS_DAYS_BACK, lastDay);

  // ---- zones, reports
  progress(0.75, "zones");
  const weeks = visibleWeeks(dates, today);
  const analysis = analyzeZones({
    terrain,
    zones,
    zoneOfCell,
    today,
    todayIndex,
    season: corrected,
    mosquito,
    p95,
    weeks,
    places: inputs.places,
    pumps: inputs.pumps,
    districts: inputs.districts,
    reports: inputs.reports,
  });
  const allReports = analyzeReports({ reports: inputs.reports, today, terrain, corrected, alone, zoneOfCell: zoneIdOf });
  const hits = countHits(allReports);

  // ---- measurement, always on the model alone
  const runs = longestRuns(alone, todayIndex);
  const basins = basinAuc(terrain, river, runs, inputs.basins);
  const pressInside = inputs.validationNow.flood.places.filter((p) => cellOf(terrain, p.lat, p.lon) >= 0).length;

  const pressWet = pressWetNow(terrain, alone, inputs.validationNow.flood.places, inputs.validationNow.flood.eventDate);

  // ---- forecast: the city's mosquito peak, and when cases should start
  const city7 = mosquito.city7;
  // the temperature for the case delay is read on the day of the city's highest 7-day risk in the analysis window (today - 48 to the last forecast day)
  const windowFrom = Math.max(0, todayIndex - ANALYSIS_DAYS_BACK);
  let windowPeak = windowFrom;
  for (let d = windowFrom; d <= lastDay; d++) if (city7[d] > city7[windowPeak]) windowPeak = d;
  let peakDay = -1;
  for (let d = todayIndex; d <= lastDay; d++) if (city7[d] > 0 && (peakDay < 0 || city7[d] > city7[peakDay])) peakDay = d;
  const delay = city7[windowPeak] > 0 ? caseDelayDays(weather.meanTemp[windowPeak]) : null;
  const mosquitoPeak = peakDay >= 0 ? dates[peakDay] : null;
  const casesStart = mosquitoPeak && delay !== null ? addDays(mosquitoPeak, delay) : null;

  // ---- layers
  const visibleFrom = Math.max(0, todayIndex - VISIBLE_DAYS_BACK);
  const cells = terrain.columns * terrain.rows;
  const todayWater = encodeLayer(corrected.maxDepth[todayIndex], river, (v) => waterChar(v));
  const todayRisk = new Float32Array(cells);
  for (let d = todayIndex; d <= Math.min(lastDay, todayIndex + 14); d++) {
    for (let q = 0; q < cells; q++) {
      const v = mosquito.risk7[d][q] / p95;
      if (v > todayRisk[q]) todayRisk[q] = v;
    }
  }
  const weekLayers = weeks.list.map((week, w) => {
    const water = new Float32Array(cells);
    const risk = new Float32Array(cells);
    for (const d of weeks.days[w]) {
      for (let q = 0; q < cells; q++) {
        if (corrected.maxDepth[d][q] > water[q]) water[q] = corrected.maxDepth[d][q];
        const v = mosquito.risk7[d][q] / p95;
        if (v > risk[q]) risk[q] = v;
      }
    }
    return {
      start: week.start,
      water: compressLayer(encodeLayer(water, river, (v) => waterChar(v))),
      mosquito: compressLayer(encodeLayer(risk, river, (v) => mosquitoChar(v))),
    };
  });

  const dengue: Summary["dengue"] = {
    districts: inputs.districts.map((d) => ({
      id: d.id,
      name: d.name,
      cases2026: d.cases2026,
      cases2025: d.cases2025,
      ratePer100k: d.ratePer100k,
      deaths: d.deaths,
      casesWeek: d.casesWeek,
    })),
    department: inputs.validationNow.dengue.totals,
    source: inputs.validationNow.dengue.source,
    peakWeek: inputs.validationNow.dengue.peakWeek,
    peakDates: inputs.validationNow.dengue.peakDates,
    completeThroughWeek: inputs.validationNow.dengue.completeThroughWeek,
    weeklyDepartment: { weeks: inputs.validationNow.dengue.weeks, cases: inputs.validationNow.dengue.departmentCases },
    context: inputs.validationNow.context,
  };

  const visibleDates = dates.slice(visibleFrom);
  const reportsApplied = applicable.length;
  const seconds = Math.round(((Date.now() - started) / 1000) * 10) / 10;
  progress(1, "done");

  const ew = epiWeek(today);
  const summary: Summary = {
    version: SUMMARY_VERSION,
    generatedAt: new Date().toISOString(),
    today,
    epiWeek: { year: ew.year, week: ew.week, start: ew.start },
    terrain: terrain.source,
    engine: "cpu",
    area: {
      id: inputs.areaId,
      name: inputs.areaName,
      north: terrain.north,
      south: terrain.south,
      west: terrain.west,
      east: terrain.east,
      isMainBlock: inputs.isMainBlock,
    },
    grid: {
      columns: terrain.columns,
      rows: terrain.rows,
      cellMeters: terrain.cellMeters,
      zoneCells: 17,
      zoneCount: zones.length,
    },
    days: { dates: visibleDates, todayIndex: todayIndex - visibleFrom },
    rain: {
      dailyMm: weather.rainMm.slice(visibleFrom).map(round1),
      last7Mm: round1(sum(weather.rainMm, todayIndex - 6, todayIndex)),
      next7Mm: round1(sum(weather.rainMm, todayIndex + 1, todayIndex + 7)),
      restMm: round1(sum(weather.rainMm, todayIndex + 8, lastDay)),
      lastDay: dates[lastDay],
      source: rainSource(weather),
      storm: findStorm(weather, todayIndex, inputs.validationNow),
    },
    forecast: {
      mosquitoPeak,
      peakAtEndOfForecast: peakDay >= 0 && peakDay >= lastDay - 1,
      daysToCases: delay,
      casesStart,
      casesStartWeek: casesStart ? { year: epiWeek(casesStart).year, week: epiWeek(casesStart).week } : null,
    },
    dengue,
    measurement: {
      judged: hits.judged,
      hitsAlone: hits.hitsAlone,
      hitsWithReports: hits.hitsWithReports,
      falseAlarmsAlone: hits.falseAlarmsAlone,
      missedAlone: hits.missedAlone,
      falseAlarmsWithReports: hits.falseAlarmsWithReports,
      missedWithReports: hits.missedWithReports,
      pressWet,
      pressTotal: pressInside,
      basinAuc: basins.auc === null ? null : Math.round(basins.auc * 1000) / 1000,
      basinCount: basins.count,
    },
    weeks: weeks.list,
    zones: analysis.zones,
    reports: allReports.slice(0, MAX_REPORTS),
    layers: { today: { water: todayWater, mosquito: encodeLayer(todayRisk, river, (v) => mosquitoChar(v)) }, weeks: weekLayers },
    pumps: inputs.pumps.map((p) => ({ ...p, activeToday: today >= p.from && (p.to === null || today <= p.to) })),
    replay2023: inputs.isMainBlock ? inputs.replay2023 : null,
    calculation: {
      by: inputs.by,
      seconds,
      reportsTotal: inputs.reports.length,
      reportsApplied,
      worstBalanceError: Math.max(alone.worstBalanceError, corrected.worstBalanceError),
      weather: weather.origin,
    },
  };
  return { summary, alone, corrected, mosquito, p95, todayIndex, river };
}
