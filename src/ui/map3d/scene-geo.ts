// World coordinates of the 3D scene. Meters on the ground, x to the east, z to the south, height exaggerated.
import type { TerrainGrid } from "@/model/types";

/** How much the terrain height is stretched (the legend says "exaggerated"). One place, one number. */
export const VERTICAL_EXAGGERATION = 3;

export class SceneGeo {
  readonly width: number;
  readonly depth: number;
  readonly columns: number;
  readonly rows: number;
  /** Height of each cell in scene units (exaggerated, from the lowest cell), row-major, row 0 in the north. */
  readonly height: Float32Array;
  readonly minZ: number;
  readonly maxZ: number;

  constructor(
    readonly terrain: TerrainGrid,
    smooth: Float32Array,
  ) {
    this.columns = terrain.columns;
    this.rows = terrain.rows;
    this.width = terrain.columns * terrain.cellMeters[0];
    this.depth = terrain.rows * terrain.cellMeters[1];
    let min = Infinity;
    let max = -Infinity;
    for (const z of smooth) {
      if (z < min) min = z;
      if (z > max) max = z;
    }
    this.minZ = min;
    this.maxZ = max;
    this.height = new Float32Array(smooth.length);
    for (let i = 0; i < smooth.length; i++) this.height[i] = (smooth[i] - min) * VERTICAL_EXAGGERATION;
  }

  /** World x and z of a point given by longitude and latitude. */
  toWorld(lat: number, lon: number): { x: number; z: number } {
    const t = this.terrain;
    return {
      x: ((lon - t.west) / (t.east - t.west) - 0.5) * this.width,
      z: ((t.north - lat) / (t.north - t.south) - 0.5) * this.depth,
    };
  }

  /** Cell index of a point, or -1 outside the block. */
  cellOf(lat: number, lon: number): number {
    const t = this.terrain;
    const c = Math.floor(((lon - t.west) / (t.east - t.west)) * t.columns);
    const r = Math.floor(((t.north - lat) / (t.north - t.south)) * t.rows);
    if (c < 0 || r < 0 || c >= t.columns || r >= t.rows) return -1;
    return r * t.columns + c;
  }

  /** Height of the ground at a world position, interpolated between cell centers. */
  heightAt(x: number, z: number): number {
    const fc = Math.min(this.columns - 1, Math.max(0, (x / this.width + 0.5) * this.columns - 0.5));
    const fr = Math.min(this.rows - 1, Math.max(0, (z / this.depth + 0.5) * this.rows - 0.5));
    const c0 = Math.floor(fc);
    const r0 = Math.floor(fr);
    const c1 = Math.min(this.columns - 1, c0 + 1);
    const r1 = Math.min(this.rows - 1, r0 + 1);
    const tc = fc - c0;
    const tr = fr - r0;
    const h = this.height;
    const a = h[r0 * this.columns + c0] * (1 - tc) + h[r0 * this.columns + c1] * tc;
    const b = h[r1 * this.columns + c0] * (1 - tc) + h[r1 * this.columns + c1] * tc;
    return a * (1 - tr) + b * tr;
  }

  /** World position of a point on the ground, with a lift in scene units. */
  onGround(lat: number, lon: number, lift = 0): { x: number; y: number; z: number } {
    const { x, z } = this.toWorld(lat, lon);
    return { x, y: this.heightAt(x, z) + lift, z };
  }
}
