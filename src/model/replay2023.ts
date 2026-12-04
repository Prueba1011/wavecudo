// The 2023 replay: how many weeks ahead would the app have warned? (BRIEF.md section 4 "Measuring the model fairly")
// Cyclone Yaku flooded the same streets in March and April 2023. Simulate 15 January to 30 June 2023 from dry ground with
// the rain alone (zero reports, zero pumps) and measure in the window 1 March to 30 June.
import { addDays, epiWeek } from "./calendar";
import { basinAuc, longestRuns, pressWetRuns } from "./measure";
import { percentile95, runMosquitoes, type MosquitoSeason } from "./mosquito";
import { runSeason } from "./sim-season";
import { PUDDLE_M } from "./water";
import type { Basin, Replay2023, SeasonResult, TerrainGrid, Validation2023, Weather } from "./types";

export const REPLAY_WINDOW = { from: "2023-03-01", to: "2023-06-30" };
/** The warning is the first day the city's 7-day risk reaches this share of its peak. */
export const WARNING_SHARE = 0.25;
/** For the exposure test of 2023, mosquitoes start this many days after standing water reaches half its maximum. */
export const STANDING_TO_MOSQUITO_DAYS = 21;

/** Hectares of standing water by day: end-of-day depth of 2 cm or more and less water flowed out of the cell that day than that depth. */
export function standingHectares(season: SeasonResult, terrain: TerrainGrid): number[] {
  const hectaresPerCell = (terrain.cellMeters[0] * terrain.cellMeters[1]) / 10_000;
  return season.endDepth.map((end, d) => {
    let cells = 0;
    const out = season.outflow[d];
    for (let q = 0; q < end.length; q++) if (end[q] >= PUDDLE_M && out[q] < end[q]) cells++;
    return cells * hectaresPerCell;
  });
}

export interface ReplayInput {
  terrain: TerrainGrid;
  river: Uint8Array;
  smooth: Float32Array;
  weather2023: Weather;
  validation: Validation2023;
  basins: Basin[];
  computedAt: string;
  /** The water of the replay when an engine already computed it (the 3D page), and the mosquitoes on it. */
  season?: SeasonResult;
  mosquito?: MosquitoSeason;
  onDay?: (day: number, days: number) => void;
}

export function runReplay2023(input: ReplayInput): Replay2023 {
  const { terrain, river, weather2023: weather, validation } = input;
  const season = input.season ?? runSeason({ terrain, weather, pumps: [], reports: [], smooth: input.smooth, river, onDay: input.onDay });
  const mosquito = input.mosquito ?? runMosquitoes(season.endDepth, river, weather.meanTemp);
  const dates = season.dates;

  const from = dates.findIndex((d) => d >= REPLAY_WINDOW.from);
  let to = dates.length - 1;
  while (to > 0 && dates[to] > REPLAY_WINDOW.to) to--;
  if (from < 0 || to < from) throw new Error("La serie de 2023 no cubre la ventana de medición.");

  const percentile = percentile95(mosquito.risk7, from, to);

  let peak = from;
  for (let d = from; d <= to; d++) if (mosquito.city7[d] > mosquito.city7[peak]) peak = d;
  let warning = peak;
  for (let d = from; d <= to; d++) {
    if (mosquito.city7[d] >= WARNING_SHARE * mosquito.city7[peak]) {
      warning = d;
      break;
    }
  }

  const runs = longestRuns(season, dates.length - 1);
  const basins = basinAuc(terrain, river, runs, input.basins);
  const placesInside = validation.flood.places.length;
  const pressWet = pressWetRuns(terrain, runs, validation.flood.places);

  const standing = standingHectares(season, terrain);
  const standingMax = Math.max(...standing);
  const halfDay = standing.findIndex((h) => h >= standingMax / 2);
  const mosquitoStart = halfDay >= 0 && standingMax > 0 ? addDays(dates[halfDay], STANDING_TO_MOSQUITO_DAYS) : null;

  const warningWeek = epiWeek(dates[warning]).week;
  const modelPeakWeek = epiWeek(dates[peak]).week;
  const realPeakWeek = validation.dengue.peakWeek;
  return {
    computedAt: input.computedAt,
    window: REPLAY_WINDOW,
    warningDate: dates[warning],
    warningWeek,
    modelPeakDate: dates[peak],
    modelPeakWeek,
    realPeakWeek,
    realPeakDates: validation.dengue.peakDates,
    weeksOfWarning: realPeakWeek - warningWeek,
    peakWeeksEarly: realPeakWeek - modelPeakWeek,
    riskPercentile: percentile,
    basinAuc: basins.auc,
    basinCount: basins.count,
    pressWet,
    pressTotal: placesInside,
    mosquitoStartDate: mosquitoStart,
    worstBalanceError: season.worstBalanceError,
  };
}
