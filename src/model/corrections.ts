// Reports correct the map (BRIEF.md section 4 "Reports correct the map").
// Corrections apply at the end of the report's day, after that day is simulated, to the report's cell and its 8
// neighbors, leaving out river cells.
import { cellOf } from "./terrain";
import type { WaterEngine } from "./water";
import type { Report, TerrainGrid } from "./types";

/** A water or dried report that can correct the map: precise location, inside the block, inside the simulated days. */
export interface PreparedReport {
  id: string;
  type: "water" | "dried";
  cell: number;
  dayIndex: number;
  depthM: number;
  order: number;
}

/** Share of the reported depth guaranteed on the 4 days that follow a water report: 80, 60, 40 and 20 %. */
export const PERSISTENCE = [0.8, 0.6, 0.4, 0.2];

/** Depth used when a water report carries none. The API always sets one (1 to 200 cm); the news reports use 30 cm. */
const DEFAULT_DEPTH_CM = 30;

/** Reports that correct the map, in the order they are applied within a day (received time, then id). */
export function prepareReports(reports: Report[], grid: TerrainGrid, dates: string[]): PreparedReport[] {
  const dayIndex = new Map<string, number>();
  dates.forEach((d, i) => dayIndex.set(d, i));
  const prepared: PreparedReport[] = [];
  const sorted = [...reports].sort((a, b) => (a.receivedAt < b.receivedAt ? -1 : a.receivedAt > b.receivedAt ? 1 : a.id < b.id ? -1 : 1));
  for (const r of sorted) {
    if (r.type === "containers" || r.approxLocation) continue;
    const day = dayIndex.get(r.date);
    if (day === undefined) continue;
    const cell = cellOf(grid, r.lat, r.lon);
    if (cell < 0) continue;
    prepared.push({
      id: r.id,
      type: r.type === "dried" ? "dried" : "water",
      cell,
      dayIndex: day,
      depthM: r.type === "dried" ? 0 : (r.depthCm ?? DEFAULT_DEPTH_CM) / 100,
      order: prepared.length,
    });
  }
  return prepared;
}

/** One report applied at the end of its day: its cell, the depth, and the cells it sets (its own and the 8 around it, without river cells). */
export interface DayReport {
  id: string;
  cell: number;
  depthM: number;
  area: number[];
}
/** What happens at the end of one day: persistence minimums first (an exact report then overrides them), then the day's reports in order. */
export interface DayCorrection {
  floor: Float32Array | null;
  reports: DayReport[];
}
/** The report's cell and its 8 neighbors, leaving out river cells and cells outside the grid. */
function areaOf(cell: number, columns: number, rows: number, river: Uint8Array): number[] {
  const r0 = Math.floor(cell / columns);
  const c0 = cell - r0 * columns;
  const cells: number[] = [];
  for (let r = r0 - 1; r <= r0 + 1; r++) {
    if (r < 0 || r >= rows) continue;
    for (let c = c0 - 1; c <= c0 + 1; c++) {
      if (c < 0 || c >= columns) continue;
      const q = r * columns + c;
      if (river[q] === 0) cells.push(q);
    }
  }
  return cells;
}

/**
 * The whole correction schedule of a season, worked out once from the reports: for each day, the persistence minimums
 * (80, 60, 40 and 20 % of a water report's depth on the 4 days after it; a dried report clears the minimums still ahead)
 * and the reports of the day. The CPU engine and the GPU engine both apply this list, so they apply the same corrections.
 */
export function planCorrections(reports: PreparedReport[], columns: number, rows: number, river: Uint8Array, days: number): (DayCorrection | null)[] {
  const cells = columns * rows;
  const plan: (DayCorrection | null)[] = new Array(days).fill(null);
  const floors = new Map<number, Float32Array>();
  const byDay = new Map<number, PreparedReport[]>();
  for (const r of reports) {
    const list = byDay.get(r.dayIndex);
    if (list) list.push(r);
    else byDay.set(r.dayIndex, [r]);
  }
  for (let day = 0; day < days; day++) {
    const floor = floors.get(day) ?? null;
    floors.delete(day);
    const dayReports: DayReport[] = [];
    for (const report of byDay.get(day) ?? []) {
      const area = areaOf(report.cell, columns, rows, river);
      if (report.type === "water") {
        for (let k = 1; k <= PERSISTENCE.length; k++) {
          if (day + k >= days) break;
          let next = floors.get(day + k);
          if (!next) {
            next = new Float32Array(cells);
            floors.set(day + k, next);
          }
          const minimum = PERSISTENCE[k - 1] * report.depthM;
          for (const q of area) if (minimum > next[q]) next[q] = minimum;
        }
      } else {
        for (let k = 1; k <= PERSISTENCE.length; k++) {
          const next = floors.get(day + k);
          if (!next) continue;
          for (const q of area) next[q] = 0;
        }
      }
      dayReports.push({ id: report.id, cell: report.cell, depthM: report.depthM, area });
    }
    if (floor || dayReports.length > 0) plan[day] = { floor, reports: dayReports };
  }
  return plan;
}

/** Applies a season's correction plan to the CPU engine, day by day. */
export class Corrector {
  /** What the model said in each report's own cell, before the report was applied. */
  readonly modelSaid = new Map<string, { maxCm: number; endCm: number }>();
  constructor(
    private readonly engine: WaterEngine,
    private readonly plan: (DayCorrection | null)[],
  ) {}
  applyDay(day: number): void {
    const entry = this.plan[day];
    if (!entry) return;
    const engine = this.engine;
    if (entry.floor) {
      const floor = entry.floor;
      for (let q = 0; q < engine.cells; q++) {
        const minimum = floor[q];
        if (minimum > 0 && engine.depthAt(q) < minimum) engine.setDepth(q, minimum);
      }
    }
    for (const report of entry.reports) {
      this.modelSaid.set(report.id, { maxCm: engine.maxAt(report.cell) * 100, endCm: engine.depthAt(report.cell) * 100 });
      for (const q of report.area) engine.setDepth(q, report.depthM);
    }
  }
}
