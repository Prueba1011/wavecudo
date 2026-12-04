// City blocks (BRIEF.md section 8): the city is calculated in blocks of 135 × 135 cells of the 1 × 1 degree terrain mosaic,
// aligned with the main block so they tile edge to edge. A block is named by its offset in blocks east and south of the main one:
// b0_0 is the main block, b1_0 the one to its east, b0_-1 the one to its north. Shared by the server and the pages.

/** North-west corner of the mosaic S06W081 (degrees) and its pixels per degree. */
export const MOSAIC_WEST = -81;
export const MOSAIC_NORTH = -5;
export const MOSAIC_PIXELS = 3600;
/** Pixel position of the main block inside the mosaic, and the side of every block in pixels (cells). */
export const MAIN_X = 1246;
export const MAIN_Y = 605;
export const BLOCK_SIDE = 135;

export interface BlockBounds {
  north: number;
  south: number;
  west: number;
  east: number;
}

export interface BlockOffsets {
  east: number;
  south: number;
}

export function blockId(east: number, south: number): string {
  return `b${east}_${south}`;
}

/** Offsets of a block id, or null when the id is not a block id. */
export function blockOffsets(id: string): BlockOffsets | null {
  const m = /^b(-?\d{1,2})_(-?\d{1,2})$/.exec(id);
  if (!m) return null;
  return { east: Number(m[1]), south: Number(m[2]) };
}

/** Pixel position (top-left) of a block inside the mosaic. */
export function blockPixel(east: number, south: number): { x: number; y: number } {
  return { x: MAIN_X + BLOCK_SIDE * east, y: MAIN_Y + BLOCK_SIDE * south };
}

/** True when the whole block lies inside the mosaic. */
export function blockInMosaic(east: number, south: number): boolean {
  const { x, y } = blockPixel(east, south);
  return x >= 0 && y >= 0 && x + BLOCK_SIDE <= MOSAIC_PIXELS && y + BLOCK_SIDE <= MOSAIC_PIXELS;
}

/** Bounds from the pixel position: north = −5 − y / 3600, west = −81 + x / 3600. */
export function blockBounds(east: number, south: number): BlockBounds {
  const { x, y } = blockPixel(east, south);
  return {
    north: MOSAIC_NORTH - y / MOSAIC_PIXELS,
    south: MOSAIC_NORTH - (y + BLOCK_SIDE) / MOSAIC_PIXELS,
    west: MOSAIC_WEST + x / MOSAIC_PIXELS,
    east: MOSAIC_WEST + (x + BLOCK_SIDE) / MOSAIC_PIXELS,
  };
}

/** The block that holds a point, or null when the point (or its block) falls outside the mosaic. */
export function blockAt(lat: number, lon: number): (BlockOffsets & { id: string }) | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const px = (lon - MOSAIC_WEST) * MOSAIC_PIXELS;
  const py = (MOSAIC_NORTH - lat) * MOSAIC_PIXELS;
  const east = Math.floor((px - MAIN_X) / BLOCK_SIDE);
  const south = Math.floor((py - MAIN_Y) / BLOCK_SIDE);
  if (!blockInMosaic(east, south)) return null;
  return { id: blockId(east, south), east, south };
}

/** Cell size in meters at the block's middle latitude: east-west and north-south. */
export function blockCellMeters(bounds: BlockBounds): [number, number] {
  const lat = Math.abs((bounds.north + bounds.south) / 2);
  // toFixed rounds the binary value, as the main block's file was written (110574 / 3600 = 30.71)
  const round2 = (v: number) => Number(v.toFixed(2));
  return [round2((111320 * Math.cos((lat * Math.PI) / 180)) / MOSAIC_PIXELS), round2(110574 / MOSAIC_PIXELS)];
}
