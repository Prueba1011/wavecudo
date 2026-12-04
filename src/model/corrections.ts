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

export class Corrector {
  /** What the model said in each report's own cell, before the report was applied. */
  readonly modelSaid = new Map<string, { maxCm: number; endCm: number }>();
  private readonly byDay = new Map<number, PreparedReport[]>();
  private readonly floors = new Map<number, Float32Array>();

  constructor(
    private readonly engine: WaterEngine,
    reports: PreparedReport[],
    private readonly days: number,
  ) {
    for (const r of reports) {
      const list = this.byDay.get(r.dayIndex);
      if (list) list.push(r);
      else this.byDay.set(r.dayIndex, [r]);
    }
  }

  /** The report's cell and its 8 neighbors, leaving out river cells and cells outside the grid. */
  private area(cell: number): number[] {
    const { columns, rows } = this.engine;
    const r0 = Math.floor(cell / columns);
    const c0 = cell - r0 * columns;
    const cells: number[] = [];
    for (let r = r0 - 1; r <= r0 + 1; r++) {
      if (r < 0 || r >= rows) continue;
      for (let c = c0 - 1; c <= c0 + 1; c++) {
        if (c < 0 || c >= columns) continue;
        const q = r * columns + c;
        if (!this.engine.isRiver(q)) cells.push(q);
      }
    }
    return cells;
  }

  private floorFor(day: number): Float32Array {
    let floor = this.floors.get(day);
    if (!floor) {
      floor = new Float32Array(this.engine.cells);
      this.floors.set(day, floor);
    }
    return floor;
  }

  /** Applies the day's corrections: persistence from earlier reports first, then the day's own reports (an exact report overrides persistence). */
  applyDay(day: number): void {
    const engine = this.engine;
    const floor = this.floors.get(day);
    if (floor) {
      for (let q = 0; q < engine.cells; q++) {
        const minimum = floor[q];
        if (minimum > 0 && engine.depthAt(q) < minimum) engine.setDepth(q, minimum);
      }
      this.floors.delete(day);
    }
    const today = this.byDay.get(day);
    if (!today) return;
    for (const report of today) {
      this.modelSaid.set(report.id, {
        maxCm: engine.maxAt(report.cell) * 100,
        endCm: engine.depthAt(report.cell) * 100,
      });
      const cells = this.area(report.cell);
      if (report.type === "water") {
        for (const q of cells) engine.setDepth(q, report.depthM);
        for (let k = 1; k <= PERSISTENCE.length; k++) {
          if (day + k >= this.days) break;
          const next = this.floorFor(day + k);
          const minimum = PERSISTENCE[k - 1] * report.depthM;
          for (const q of cells) if (minimum > next[q]) next[q] = minimum;
        }
      } else {
        for (const q of cells) engine.setDepth(q, 0);
        for (let k = 1; k <= PERSISTENCE.length; k++) {
          const next = this.floors.get(day + k);
          if (!next) continue;
          for (const q of cells) next[q] = 0;
        }
      }
    }
  }
}
