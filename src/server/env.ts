// The one place that reads environment variables (names are listed in .env.example).
import path from "node:path";
import { limaDate } from "../model/calendar";

/** Folder for runtime data. Relative paths count from the folder the process runs in. */
export function dataDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR?.trim() || "data/runtime");
}

/** The read-only assets folder (sourced data and the terrain mosaic). */
export function assetsDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ "assets");
}

/** Today's Lima date. Tests pin it with WAVECUDO_TODAY (a YYYY-MM-DD date). */
export function today(now: number = Date.now()): string {
  const pinned = process.env.WAVECUDO_TODAY?.trim();
  if (pinned && /^\d{4}-\d{2}-\d{2}$/.test(pinned)) return pinned;
  return limaDate(now);
}

/** Tests set WAVECUDO_OFFLINE=1 so no live request is made and the stored backups are used. */
export function offline(): boolean {
  const v = process.env.WAVECUDO_OFFLINE?.trim();
  return v === "1" || v?.toLowerCase() === "true";
}

/**
 * Base address of the Nominatim service for place lookups on the server. Tests point NOMINATIM_URL to a local stub.
 * Offline without a stub there is no lookup (null).
 */
export function nominatimUrl(): string | null {
  const set = process.env.NOMINATIM_URL?.trim();
  if (set) return set.replace(/\/+$/, "");
  return offline() ? null : "https://nominatim.openstreetmap.org";
}

/** "true" lets the server model the blocks people request, after the main block, and refresh them once a day. */
export function modelRequestedAreas(): boolean {
  return process.env.MODEL_REQUESTED_AREAS?.trim().toLowerCase() === "true";
}
