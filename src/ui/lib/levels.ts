import type { Level, Summary, ZoneSummary } from "@/model/types";

export const LEVELS: Level[] = ["high", "medium", "low", "none"];

/** The city alert: high when any zone is high, medium when any is medium, else low. */
export function cityLevel(summary: Summary): Exclude<Level, "none"> {
  if (summary.zones.some((z) => z.alert.level === "high")) return "high";
  if (summary.zones.some((z) => z.alert.level === "medium")) return "medium";
  return "low";
}

export function countByLevel(summary: Summary): Record<Level, number> {
  const counts: Record<Level, number> = { high: 0, medium: 0, low: 0, none: 0 };
  for (const z of summary.zones) counts[z.alert.level]++;
  return counts;
}

export function zoneById(summary: Summary, id: string | null | undefined): ZoneSummary | null {
  if (!id) return null;
  const wanted = id.trim().toUpperCase();
  return summary.zones.find((z) => z.id === wanted) ?? null;
}

/** The zone that holds a point, or null when the point is outside the modeled block. */
export function zoneAt(summary: Summary, lat: number, lon: number): ZoneSummary | null {
  const { north, south, west, east } = summary.area;
  if (lat > north || lat < south || lon < west || lon > east) return null;
  const { columns, rows, zoneCells } = summary.grid;
  const c = Math.min(columns - 1, Math.floor(((lon - west) / (east - west)) * columns));
  const r = Math.min(rows - 1, Math.floor(((north - lat) / (north - south)) * rows));
  const id = `${String.fromCharCode(65 + Math.floor(c / zoneCells))}${Math.floor(r / zoneCells) + 1}`;
  return zoneById(summary, id);
}

/** Highest value of today's alert zones that the poster shows as the peak: the zone's own peak date, if still ahead. */
export function peakAhead(zone: ZoneSummary, today: string): string | null {
  const p = zone.alert.peakDate;
  return p && p >= today ? p : null;
}