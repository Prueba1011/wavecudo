// Runs the water over a whole weather series: day list, hourly rain, losses, pumps and report corrections.
// The same set-up serves the model-alone run, the corrected run and the 2023 replay.
import { cellArea, cellOf, findRiver, smoothTerrain } from "./terrain";
import { Corrector, prepareReports } from "./corrections";
import {
  INFILTRATION_M_PER_DAY,
  SUBSTEPS_PER_DAY,
  SUBSTEPS_PER_HOUR,
  WaterEngine,
} from "./water";
import type { Pump, Report, SeasonResult, TerrainGrid, Weather } from "./types";

/** Largest imbalance over cumulative rain a day may end with: 0.1 %. */
export const BALANCE_LIMIT = 0.001;

export interface SeasonInput {
  terrain: TerrainGrid;
  weather: Weather;
  /** Pumps that run (none for the 2023 replay). */
  pumps: Pump[];
  /** Reports that correct the map (none for the model-alone run and the replay). */
  reports: Report[];
  /** Optional precomputed terrain, so several runs share it. */
  smooth?: Float32Array;
  river?: Uint8Array;
  /** Called after each day, for progress. */
  onDay?: (dayIndex: number, days: number) => void;
}

interface PumpCells {
  pump: Pump;
  cells: number[];
}

/** Each pump's cell and its 8 neighbors, leaving out river cells and cells outside the grid. Pumps outside the block are ignored. */
function pumpCells(terrain: TerrainGrid, river: Uint8Array, pumps: Pump[]): PumpCells[] {
  const result: PumpCells[] = [];
  for (const pump of pumps) {
    const cell = cellOf(terrain, pump.lat, pump.lon);
    if (cell < 0) continue;
    const r0 = Math.floor(cell / terrain.columns);
    const c0 = cell - r0 * terrain.columns;
    const cells: number[] = [];
    for (let r = r0 - 1; r <= r0 + 1; r++) {
      if (r < 0 || r >= terrain.rows) continue;
      for (let c = c0 - 1; c <= c0 + 1; c++) {
        if (c < 0 || c >= terrain.columns) continue;
        const q = r * terrain.columns + c;
        if (river[q] === 0) cells.push(q);
      }
    }
    if (cells.length > 0) result.push({ pump, cells });
  }
  return result;
}

function isActive(pump: Pump, date: string): boolean {
  return date >= pump.from && (pump.to === null || date <= pump.to);
}

/** Pump flow per cell per substep, meters of water: `q_ls / 1000 x (86400 / 384) / cell area / number of cells`. Shares of pumps on one cell add up. */
function shareFor(terrain: TerrainGrid, pump: Pump, count: number): number {
  return ((pump.flowLps / 1000) * (86_400 / SUBSTEPS_PER_DAY)) / cellArea(terrain) / count;
}

export function runSeason(input: SeasonInput): SeasonResult {
  const { terrain, weather } = input;
  const smooth = input.smooth ?? smoothTerrain(terrain);
  const river = input.river ?? findRiver(terrain);
  const engine = new WaterEngine(smooth, terrain.columns, terrain.rows, river);
  const dates = weather.dates;
  const days = dates.length;
  const cells = engine.cells;

  const pumps = pumpCells(terrain, river, input.pumps);
  const prepared = prepareReports(input.reports, terrain, dates);
  const corrector = prepared.length > 0 ? new Corrector(engine, prepared, days) : null;

  const result: SeasonResult = {
    dates,
    columns: terrain.columns,
    rows: terrain.rows,
    river,
    endDepth: [],
    maxDepth: [],
    outflow: [],
    totals: [],
    balanceError: [],
    worstBalanceError: 0,
    modelSaid: new Map(),
  };

  let lastKey = "";
  for (let d = 0; d < days; d++) {
    const date = dates[d];
    const active = pumps.filter((p) => isActive(p.pump, date));
    const key = active.map((p) => p.pump.id).join(",");
    if (key !== lastKey) {
      if (active.length === 0) {
        engine.setPumpShares(null);
      } else {
        const shares = new Float32Array(cells);
        for (const { pump, cells: list } of active) {
          const share = shareFor(terrain, pump, list.length);
          for (const q of list) shares[q] += share;
        }
        engine.setPumpShares(shares);
      }
      lastKey = key;
    }

    engine.beginDay();
    const lossDepth = (INFILTRATION_M_PER_DAY + weather.et0Mm[d] / 1000) / SUBSTEPS_PER_DAY;
    for (let h = 0; h < 24; h++) {
      const hourMm = weather.hourlyMm ? weather.hourlyMm[d * 24 + h] : weather.rainMm[d] / 24;
      const rainPerSubstep = hourMm / 1000 / SUBSTEPS_PER_HOUR;
      for (let s = 0; s < SUBSTEPS_PER_HOUR; s++) engine.step(rainPerSubstep, lossDepth);
    }
    corrector?.applyDay(d);

    const snap = engine.snapshot();
    const totals = engine.totals();
    const error = WaterEngine.balanceError(totals);
    if (!Number.isFinite(error) || error > BALANCE_LIMIT) {
      throw new Error(`El balance de agua falló el ${date}: error de ${(error * 100).toFixed(4)} % (el límite es 0,1 %).`);
    }
    if (engine.minDepth() < 0) throw new Error(`Hay una profundidad negativa el ${date}.`);
    result.endDepth.push(snap.end);
    result.maxDepth.push(snap.max);
    result.outflow.push(snap.outflow);
    result.totals.push(totals);
    result.balanceError.push(error);
    if (error > result.worstBalanceError) result.worstBalanceError = error;
    input.onDay?.(d, days);
  }
  if (corrector) result.modelSaid = corrector.modelSaid;
  return result;
}
