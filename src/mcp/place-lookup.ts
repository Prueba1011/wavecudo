// Where a zone question points: a zone code, a point, or a place name (the summary first, then Nominatim bounded to the block).
import { nominatimUrl } from "../server/env";
import type { Summary } from "../model/types";
import { simple } from "./format";

const LETTERS = "ABCDEFGH";

/** The zone of a point, or null when the point is outside the block. */
export function zoneAt(summary: Summary, lat: number, lon: number): string | null {
  const { north, south, west, east } = summary.area;
  const { columns, rows, zoneCells } = summary.grid;
  const x = Math.floor(((lon - west) / (east - west)) * columns);
  const y = Math.floor(((north - lat) / (north - south)) * rows);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= columns || y >= rows) return null;
  const id = `${LETTERS[Math.floor(x / zoneCells)]}${Math.floor(y / zoneCells) + 1}`;
  return summary.zones.some((z) => z.id === id) ? id : null;
}

/** A place name among the exposed places and the zone reference names of the summary (case- and accent-insensitive substring). */
function zoneInSummary(summary: Summary, place: string): string | null {
  const q = simple(place);
  if (q.length === 0) return null;
  for (const z of summary.zones) {
    if (z.exposedPlaces.some((p) => simple(p.name).includes(q))) return z.id;
    if (z.referencePlace && simple(z.referencePlace).includes(q)) return z.id;
  }
  return null;
}

async function zoneFromNominatim(summary: Summary, place: string): Promise<string | null> {
  const base = nominatimUrl();
  if (!base) return null;
  const { north, south, west, east } = summary.area;
  const params = new URLSearchParams({
    format: "jsonv2",
    limit: "1",
    bounded: "1",
    q: place,
    viewbox: `${west},${north},${east},${south}`,
  });
  try {
    const response = await fetch(`${base}/search?${params}`, {
      headers: { "user-agent": "wavecudo/0.2.0 (MCP place lookup)" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const found = (await response.json()) as { lat: string; lon: string }[];
    if (!Array.isArray(found) || found.length === 0) return null;
    return zoneAt(summary, Number(found[0].lat), Number(found[0].lon));
  } catch {
    return null;
  }
}

export async function zoneOfPlace(summary: Summary, place: string): Promise<string | null> {
  return zoneInSummary(summary, place) ?? (await zoneFromNominatim(summary, place.slice(0, 120)));
}
