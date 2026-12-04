// Zones of 17 x 17 cells named A1 to H8 (letter = column from the west, number = row from the north).
import type { District, Level, TerrainGrid } from "./types";

export const ZONE_CELLS = 17;

export interface ZoneGeometry {
  id: string;
  column: number;
  row: number;
  /** Cell range, end exclusive. */
  c0: number;
  c1: number;
  r0: number;
  r1: number;
  /** Row-major cell indices of the zone. */
  cells: number[];
  /** Cells that are not river. */
  landCells: number[];
  bounds: { north: number; south: number; west: number; east: number };
  center: { lat: number; lon: number };
}

export function zoneId(column: number, row: number): string {
  return `${String.fromCharCode(65 + column)}${row + 1}`;
}

/** Parses "e7", "E7" into zone coordinates, or null. */
export function parseZoneId(text: string): { column: number; row: number } | null {
  const m = /^([A-Za-z])([1-9]\d*)$/.exec(text.trim());
  if (!m) return null;
  return { column: m[1].toUpperCase().charCodeAt(0) - 65, row: Number(m[2]) - 1 };
}

/** The zones that have at least one land cell. */
export function buildZones(grid: TerrainGrid, river: Uint8Array): ZoneGeometry[] {
  const zonesAcross = Math.ceil(grid.columns / ZONE_CELLS);
  const zonesDown = Math.ceil(grid.rows / ZONE_CELLS);
  const lonPerCell = (grid.east - grid.west) / grid.columns;
  const latPerCell = (grid.north - grid.south) / grid.rows;
  const zones: ZoneGeometry[] = [];
  for (let zr = 0; zr < zonesDown; zr++) {
    for (let zc = 0; zc < zonesAcross; zc++) {
      const c0 = zc * ZONE_CELLS;
      const c1 = Math.min(grid.columns, c0 + ZONE_CELLS);
      const r0 = zr * ZONE_CELLS;
      const r1 = Math.min(grid.rows, r0 + ZONE_CELLS);
      const cells: number[] = [];
      const landCells: number[] = [];
      for (let r = r0; r < r1; r++) {
        for (let c = c0; c < c1; c++) {
          const q = r * grid.columns + c;
          cells.push(q);
          if (river[q] === 0) landCells.push(q);
        }
      }
      if (landCells.length === 0) continue;
      const bounds = {
        north: grid.north - r0 * latPerCell,
        south: grid.north - r1 * latPerCell,
        west: grid.west + c0 * lonPerCell,
        east: grid.west + c1 * lonPerCell,
      };
      zones.push({
        id: zoneId(zc, zr),
        column: zc,
        row: zr,
        c0,
        c1,
        r0,
        r1,
        cells,
        landCells,
        bounds,
        center: { lat: (bounds.north + bounds.south) / 2, lon: (bounds.west + bounds.east) / 2 },
      });
    }
  }
  return zones;
}

/** Zone index (in the array of buildZones) of every cell, or -1 for cells in zones without land. */
export function zoneIndexByCell(grid: TerrainGrid, zones: ZoneGeometry[]): Int16Array {
  const map = new Int16Array(grid.columns * grid.rows).fill(-1);
  zones.forEach((zone, i) => {
    for (const q of zone.cells) map[q] = i;
  });
  return map;
}

function pointInRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The district polygon that contains a point, or null. */
export function districtAt(districts: District[], lat: number, lon: number): string | null {
  for (const d of districts) {
    for (const polygon of d.polygons) {
      if (polygon.length > 0 && pointInRing(lon, lat, polygon[0])) {
        let inHole = false;
        for (let h = 1; h < polygon.length; h++) if (pointInRing(lon, lat, polygon[h])) inHole = true;
        if (!inHole) return d.name;
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------- levels

/** "alto" at 0.5 or more, "medio" at 0.15 or more, "bajo" above 0.02, otherwise "ninguno". */
export function levelOf(value: number): Level {
  if (value >= 0.5) return "high";
  if (value >= 0.15) return "medium";
  if (value > 0.02) return "low";
  return "none";
}

export const LEVEL_ORDER: Record<Level, number> = { high: 3, medium: 2, low: 1, none: 0 };
