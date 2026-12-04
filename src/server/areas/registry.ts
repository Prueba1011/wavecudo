// The registry of city blocks (areas.json in the data folder): id, name, status, bounds, request and model times.
// The main block b0_0 is always there and modeled. Request addresses are kept only in memory, for the rate limit.
import { dataPath, readJson, writeJson } from "../data-dir";
import { MAIN_AREA } from "../summary-store";
import { blockAt, blockBounds, blockOffsets, type BlockBounds } from "../../model/blocks";
import type { Bilingual } from "../../model/types";

export type AreaStatus = "requested" | "modeled" | "failed";

export interface AreaEntry {
  id: string;
  name: Bilingual;
  status: AreaStatus;
  bounds: BlockBounds;
  requestedAt: string | null;
  modeledAt: string | null;
  error: string | null;
}

/** At most this many blocks waiting to be modeled at once. */
export const MAX_WAITING = 20;

export const MAIN_NAME: Bilingual = { es: "Centro de Piura", en: "Downtown Piura" };

const MAIN_ENTRY = (): AreaEntry => ({
  id: MAIN_AREA,
  name: MAIN_NAME,
  status: "modeled",
  bounds: blockBounds(0, 0),
  requestedAt: null,
  modeledAt: null,
  error: null,
});

export const defaultName = (id: string): Bilingual => ({ es: `Bloque ${id}`, en: `Block ${id}` });

function file(): string {
  return dataPath("areas.json");
}

/** All blocks, the main one first. */
export function readAreas(): AreaEntry[] {
  const saved = readJson<{ areas: AreaEntry[] }>(file())?.areas ?? [];
  const others = saved.filter((a) => a.id !== MAIN_AREA);
  const main = saved.find((a) => a.id === MAIN_AREA);
  return [{ ...MAIN_ENTRY(), ...(main ? { modeledAt: main.modeledAt } : {}) }, ...others];
}

function writeAreas(areas: AreaEntry[]): void {
  writeJson(file(), { areas });
}

export function findArea(id: string): AreaEntry | null {
  return readAreas().find((a) => a.id === id) ?? null;
}

export function updateArea(id: string, change: Partial<AreaEntry>): AreaEntry | null {
  const areas = readAreas();
  const i = areas.findIndex((a) => a.id === id);
  if (i < 0) return null;
  areas[i] = { ...areas[i], ...change, id };
  writeAreas(areas);
  return areas[i];
}

export type RequestOutcome =
  | { ok: true; area: AreaEntry; created: boolean }
  | { ok: false; status: number; message: string };

/** Registers the block holding a point, or returns the one already registered. */
export function requestArea(lat: number, lon: number, now = new Date()): RequestOutcome {
  const found = blockAt(lat, lon);
  if (!found) {
    return { ok: false, status: 400, message: "Ese punto queda fuera del relieve disponible (latitud −6 a −5, longitud −81 a −80)." };
  }
  const areas = readAreas();
  const existing = areas.find((a) => a.id === found.id);
  if (existing) return { ok: true, area: existing, created: false };
  if (areas.filter((a) => a.status === "requested").length >= MAX_WAITING) {
    return { ok: false, status: 429, message: "Hay muchas áreas esperando su cálculo. Intente más tarde." };
  }
  const offsets = blockOffsets(found.id)!;
  const area: AreaEntry = {
    id: found.id,
    name: defaultName(found.id),
    status: "requested",
    bounds: blockBounds(offsets.east, offsets.south),
    requestedAt: now.toISOString(),
    modeledAt: null,
    error: null,
  };
  writeAreas([...areas, area]);
  return { ok: true, area, created: true };
}

/** The next block to model: requested ones first, then modeled ones whose summary is from an earlier day. */
export function nextToModel(summaryDate: (id: string) => string | null, today: string): AreaEntry | null {
  const areas = readAreas().filter((a) => a.id !== MAIN_AREA);
  const requested = areas.find((a) => a.status === "requested");
  if (requested) return requested;
  return areas.find((a) => a.status === "modeled" && (summaryDate(a.id) ?? "") < today) ?? null;
}
