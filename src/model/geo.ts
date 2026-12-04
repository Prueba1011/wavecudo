// Piura as a box: reports anywhere inside it are accepted (BRIEF.md sections 6 and 11).
export const PIURA_BOX = { south: -5.3, north: -5.1, west: -80.75, east: -80.52 };

export function insidePiura(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= PIURA_BOX.south && lat <= PIURA_BOX.north && lon >= PIURA_BOX.west && lon <= PIURA_BOX.east;
}