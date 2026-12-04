// Terrain: 3 x 3 smoothing and the river channel (BRIEF.md section 4 "Terrain").
import type { TerrainGrid } from "./types";

/** 3 x 3 mean with the edge cells repeated at the border. */
export function smoothTerrain(grid: TerrainGrid): Float32Array {
  const { columns, rows, z } = grid;
  const out = new Float32Array(columns * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      let sum = 0;
      for (let dr = -1; dr <= 1; dr++) {
        const rr = Math.min(rows - 1, Math.max(0, r + dr));
        for (let dc = -1; dc <= 1; dc++) {
          const cc = Math.min(columns - 1, Math.max(0, c + dc));
          sum += z[rr * columns + cc];
        }
      }
      out[r * columns + c] = sum / 9;
    }
  }
  return out;
}

/** Highest raw terrain still counted as river channel, meters. */
export const RIVER_MAX_Z = 23.5;

/**
 * River channel, found on the raw (unsmoothed) grid: a 4-neighbor flood fill from the lowest cell of the north row
 * through cells at or below 23.5 m. Returns 1 for river cells and 0 for land.
 */
export function findRiver(grid: TerrainGrid): Uint8Array {
  const { columns, rows, z } = grid;
  const river = new Uint8Array(columns * rows);
  let start = 0;
  for (let c = 1; c < columns; c++) if (z[c] < z[start]) start = c;
  if (z[start] > RIVER_MAX_Z) return river;
  const stack = [start];
  river[start] = 1;
  while (stack.length > 0) {
    const i = stack.pop() as number;
    const r = Math.floor(i / columns);
    const c = i - r * columns;
    const neighbors = [
      c > 0 ? i - 1 : -1,
      c < columns - 1 ? i + 1 : -1,
      r > 0 ? i - columns : -1,
      r < rows - 1 ? i + columns : -1,
    ];
    for (const j of neighbors) {
      if (j >= 0 && river[j] === 0 && z[j] <= RIVER_MAX_Z) {
        river[j] = 1;
        stack.push(j);
      }
    }
  }
  return river;
}

/** Cell index (row-major) of a point, or -1 when the point is outside the grid. */
export function cellOf(grid: TerrainGrid, lat: number, lon: number): number {
  if (lat > grid.north || lat < grid.south || lon < grid.west || lon > grid.east) return -1;
  let c = Math.floor(((lon - grid.west) / (grid.east - grid.west)) * grid.columns);
  let r = Math.floor(((grid.north - lat) / (grid.north - grid.south)) * grid.rows);
  if (c >= grid.columns) c = grid.columns - 1;
  if (r >= grid.rows) r = grid.rows - 1;
  return r * grid.columns + c;
}

/** Latitude and longitude of the center of a cell. */
export function cellCenter(grid: TerrainGrid, index: number): { lat: number; lon: number } {
  const r = Math.floor(index / grid.columns);
  const c = index - r * grid.columns;
  return {
    lat: grid.north - ((r + 0.5) / grid.rows) * (grid.north - grid.south),
    lon: grid.west + ((c + 0.5) / grid.columns) * (grid.east - grid.west),
  };
}

/** Area of one cell, square meters. */
export function cellArea(grid: TerrainGrid): number {
  return grid.cellMeters[0] * grid.cellMeters[1];
}

/** Distance in meters between two points (equirectangular, fine at city scale). */
export function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const mLat = 110_574;
  const mLon = 111_320 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  const dy = (lat2 - lat1) * mLat;
  const dx = (lon2 - lon1) * mLon;
  return Math.sqrt(dx * dx + dy * dy);
}
