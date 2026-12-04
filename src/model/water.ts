// CPU water engine: a "pipes" relaxation scheme on surface water + terrain (BRIEF.md section 4 "Water").
//
// State and arithmetic follow what the WebGPU shader does (spec 4): the water lives in Float32Array, neighbor flow is
// computed from the terrain difference plus the water difference (never from a large sum), and the order of the
// steps inside a substep is fixed: flows, rain, losses, pumps, river. Totals are summed in float64.
//
// The grid is stored with a one-cell ghost border. Ghost terrain is mirrored (2 x edge cell - the cell opposite it)
// and ghost water copies the edge cell, so the same flow formula works at the edges and water leaves where the
// terrain goes down outward.
import type { BalanceTotals } from "./types";

export const SUBSTEPS_PER_HOUR = 16;
export const SUBSTEPS_PER_DAY = 24 * SUBSTEPS_PER_HOUR;
export const FLOW_FRACTION = 0.2;
/** Infiltration, meters per day. */
export const INFILTRATION_M_PER_DAY = 0.004;
/** Depth that counts as a puddle, meters. Rounded to single precision so a depth stored as 2 cm counts. */
export const PUDDLE_M = Math.fround(0.02);

export interface DaySnapshot {
  end: Float32Array;
  max: Float32Array;
  outflow: Float32Array;
}

export class WaterEngine {
  readonly columns: number;
  readonly rows: number;
  readonly cells: number;
  private readonly width: number;
  private readonly padded: number;
  private readonly w: Float32Array;
  private readonly mx: Float32Array;
  private readonly out: Float32Array;
  private readonly dz: Float32Array;
  private readonly fx: Float32Array;
  private readonly riverP: Uint8Array;
  private pumpP: Float32Array;
  private readonly pIndex: Int32Array;

  // cumulative totals, in meters summed over all cells
  private rain = 0;
  private setTotal = 0;
  private removedTotal = 0;
  private outflowTotal = 0;
  private lossesTotal = 0;
  private pumpedTotal = 0;

  constructor(terrain: Float32Array, columns: number, rows: number, river: Uint8Array) {
    if (columns < 3 || rows < 3) throw new Error("El relieve es demasiado pequeño para simular.");
    this.columns = columns;
    this.rows = rows;
    this.cells = columns * rows;
    this.width = columns + 2;
    this.padded = (columns + 2) * (rows + 2);
    this.w = new Float32Array(this.padded);
    this.mx = new Float32Array(this.padded);
    this.out = new Float32Array(this.padded);
    this.dz = new Float32Array(this.padded * 4);
    this.fx = new Float32Array(this.padded * 4);
    this.riverP = new Uint8Array(this.padded);
    this.pumpP = new Float32Array(this.padded);
    this.pIndex = new Int32Array(this.cells);

    const W = this.width;
    const zp = new Float32Array(this.padded);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        const p = (r + 1) * W + (c + 1);
        const q = r * columns + c;
        this.pIndex[q] = p;
        zp[p] = terrain[q];
        this.riverP[p] = river[q];
      }
    }
    // mirrored ghost terrain: 2 x edge cell - the cell opposite it
    for (let r = 0; r < rows; r++) {
      const row = (r + 1) * W;
      zp[row] = 2 * zp[row + 1] - zp[row + 2];
      zp[row + columns + 1] = 2 * zp[row + columns] - zp[row + columns - 1];
    }
    for (let c = 0; c < columns; c++) {
      const col = c + 1;
      zp[col] = 2 * zp[W + col] - zp[2 * W + col];
      zp[(rows + 1) * W + col] = 2 * zp[rows * W + col] - zp[(rows - 1) * W + col];
    }
    // flow directions: 0 east, 1 west, 2 south, 3 north
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        const p = (r + 1) * W + (c + 1);
        const q = p * 4;
        this.dz[q] = zp[p] - zp[p + 1];
        this.dz[q + 1] = zp[p] - zp[p - 1];
        this.dz[q + 2] = zp[p] - zp[p + W];
        this.dz[q + 3] = zp[p] - zp[p - W];
      }
    }
  }

  /** The terrain differences toward the 4 neighbors (east, west, south, north) of each cell, row-major unpadded, 4 per cell. The WebGPU engine reads the same table, so both start from the same mirrored terrain. */
  flowDifferences(): Float32Array {
    const table = new Float32Array(this.cells * 4);
    for (let q = 0; q < this.cells; q++) {
      const p = this.pIndex[q] * 4;
      for (let k = 0; k < 4; k++) table[q * 4 + k] = this.dz[p + k];
    }
    return table;
  }
  /** Sets the pump shares (meters per substep, per cell, row-major unpadded). Pass null for no pumps. */
  setPumpShares(shares: Float32Array | null): void {
    this.pumpP.fill(0);
    if (!shares) return;
    for (let q = 0; q < this.cells; q++) this.pumpP[this.pIndex[q]] = shares[q];
  }

  beginDay(): void {
    this.mx.set(this.w);
    this.out.fill(0);
  }

  /** One substep: flows, rain, losses, pumps, river. Depths in meters. */
  step(rainDepth: number, lossDepth: number): void {
    const { w, mx, out, dz, fx, riverP, pumpP, columns, rows } = this;
    const W = this.width;

    // ghost water copies the edge cell
    for (let r = 0; r < rows; r++) {
      const row = (r + 1) * W;
      w[row] = w[row + 1];
      w[row + columns + 1] = w[row + columns];
    }
    for (let c = 0; c < columns; c++) {
      const col = c + 1;
      w[col] = w[W + col];
      w[(rows + 1) * W + col] = w[rows * W + col];
    }

    // 1. flows, from the state at the start of the substep
    for (let r = 0; r < rows; r++) {
      const base = (r + 1) * W + 1;
      for (let p = base; p < base + columns; p++) {
        const q = p * 4;
        const wi = w[p];
        if (wi <= 0) {
          fx[q] = 0;
          fx[q + 1] = 0;
          fx[q + 2] = 0;
          fx[q + 3] = 0;
          continue;
        }
        const d0 = dz[q] + (wi - w[p + 1]);
        const d1 = dz[q + 1] + (wi - w[p - 1]);
        const d2 = dz[q + 2] + (wi - w[p + W]);
        const d3 = dz[q + 3] + (wi - w[p - W]);
        let f0 = d0 > 0 ? FLOW_FRACTION * d0 : 0;
        let f1 = d1 > 0 ? FLOW_FRACTION * d1 : 0;
        let f2 = d2 > 0 ? FLOW_FRACTION * d2 : 0;
        let f3 = d3 > 0 ? FLOW_FRACTION * d3 : 0;
        let total = f0 + f1 + f2 + f3;
        if (total > wi) {
          const s = wi / total;
          f0 *= s;
          f1 *= s;
          f2 *= s;
          f3 *= s;
          total = wi;
        }
        fx[q] = f0;
        fx[q + 1] = f1;
        fx[q + 2] = f2;
        fx[q + 3] = f3;
        out[p] += total;
      }
    }

    // water that leaves the grid through its edges
    let edge = 0;
    for (let r = 0; r < rows; r++) {
      const row = (r + 1) * W;
      edge += fx[(row + 1) * 4 + 1] + fx[(row + columns) * 4];
    }
    for (let c = 0; c < columns; c++) {
      const col = c + 1;
      edge += fx[(W + col) * 4 + 3] + fx[(rows * W + col) * 4 + 2];
    }

    // 2 to 5. rain, losses, pumps and river, cell by cell on the flowed state
    let losses = 0;
    let pumped = 0;
    let river = 0;
    for (let r = 0; r < rows; r++) {
      const base = (r + 1) * W + 1;
      for (let p = base; p < base + columns; p++) {
        const q = p * 4;
        const outTotal = fx[q] + fx[q + 1] + fx[q + 2] + fx[q + 3];
        const inflow = fx[(p - 1) * 4] + fx[(p + 1) * 4 + 1] + fx[(p - W) * 4 + 2] + fx[(p + W) * 4 + 3];
        let v = w[p] - outTotal + inflow + rainDepth;
        if (v < 0) v = 0;
        const loss = lossDepth < v ? lossDepth : v;
        v -= loss;
        losses += loss;
        const share = pumpP[p];
        if (share > 0) {
          const take = share < v ? share : v;
          v -= take;
          pumped += take;
        }
        if (riverP[p] === 1) {
          river += v;
          v = 0;
        }
        w[p] = v;
        const stored = w[p];
        if (stored > mx[p]) mx[p] = stored;
      }
    }

    this.rain += rainDepth * this.cells;
    this.lossesTotal += losses;
    this.pumpedTotal += pumped;
    this.outflowTotal += edge + river;
  }

  // -------------------------------------------------- corrections (real, unpadded cell index)

  depthAt(q: number): number {
    return this.w[this.pIndex[q]];
  }

  maxAt(q: number): number {
    return this.mx[this.pIndex[q]];
  }

  /** Sets the depth of a cell. The day's highest depth becomes the larger of the model's and the set value. Counts "set" or "removed". */
  setDepth(q: number, depth: number): void {
    const p = this.pIndex[q];
    const before = this.w[p];
    this.w[p] = depth;
    const after = this.w[p];
    const delta = after - before;
    if (delta > 0) this.setTotal += delta;
    else this.removedTotal -= delta;
    if (after > this.mx[p]) this.mx[p] = after;
  }

  isRiver(q: number): boolean {
    return this.riverP[this.pIndex[q]] === 1;
  }

  // -------------------------------------------------- totals and snapshots

  /** Sum of the water on the terrain, meters over all cells, in float64. */
  waterOnTerrain(): number {
    let sum = 0;
    for (let q = 0; q < this.cells; q++) sum += this.w[this.pIndex[q]];
    return sum;
  }

  totals(): BalanceTotals {
    return {
      rain: this.rain,
      set: this.setTotal,
      removed: this.removedTotal,
      onTerrain: this.waterOnTerrain(),
      outflow: this.outflowTotal,
      losses: this.lossesTotal,
      pumped: this.pumpedTotal,
    };
  }

  /** The imbalance over the cumulative rain. Zero while no rain has fallen and the books are empty. */
  static balanceError(t: BalanceTotals): number {
    const imbalance = Math.abs(t.rain + t.set - t.removed - (t.onTerrain + t.outflow + t.losses + t.pumped));
    if (t.rain <= 0) return imbalance > 1e-6 ? Infinity : 0;
    return imbalance / t.rain;
  }

  minDepth(): number {
    let min = Infinity;
    for (let q = 0; q < this.cells; q++) {
      const v = this.w[this.pIndex[q]];
      if (v < min) min = v;
    }
    return min;
  }

  /** Copies of the end-of-day depth, the day's highest depth and the day's outflow per cell. */
  snapshot(): DaySnapshot {
    const end = new Float32Array(this.cells);
    const max = new Float32Array(this.cells);
    const outflow = new Float32Array(this.cells);
    for (let q = 0; q < this.cells; q++) {
      const p = this.pIndex[q];
      end[q] = this.w[p];
      max[q] = this.mx[p];
      outflow[q] = this.out[p];
    }
    return { end, max, outflow };
  }
}
