// One calculation of a block, from the files to the summary on disk. Used by `npm run calc` and, from spec 2, by the scheduler.
import { today as lima } from "./env";
import {
  loadBasins,
  loadDistricts,
  loadMainTerrain,
  loadPlaces,
  loadPumps,
  loadValidation2023,
  loadValidationNow,
  loadWeather2023,
} from "./assets";
import { readReports } from "./reports-store";
import { cropTerrain, readTerrainFile, terrainReady } from "./areas/terrain-crop";
import { findArea, MAIN_NAME, updateArea } from "./areas/registry";
import { terrainFromRaw } from "./assets";
import { MAIN_AREA, readReplay, writeReplay, writeSummary } from "./summary-store";
import { loadWeather } from "./weather";
import { runBlock } from "../model/run";
import { runReplay2023 } from "../model/replay2023";
import { findRiver, smoothTerrain } from "../model/terrain";
import type { Replay2023, Summary } from "../model/types";

export interface CalculateOptions {
  areaId?: string;
  /** Who started it: "calc", "scheduler", "team". */
  by: string;
  /** Redo the 2023 replay even when it is stored. */
  redo2023?: boolean;
  onProgress?: (fraction: number, label: string) => void;
}

export interface CalculateResult {
  summary: Summary;
  replayWasRun: boolean;
  weatherNote: string | null;
}

/** Runs the replay of 2023 and stores it. */
export function computeReplay(onDay?: (day: number, days: number) => void): Replay2023 {
  const terrain = loadMainTerrain();
  const replay = runReplay2023({
    terrain,
    river: findRiver(terrain),
    smooth: smoothTerrain(terrain),
    weather2023: loadWeather2023(),
    validation: loadValidation2023(),
    basins: loadBasins(),
    computedAt: new Date().toISOString(),
    onDay,
  });
  writeReplay(replay);
  return replay;
}

export async function calculate(options: CalculateOptions): Promise<CalculateResult> {
  const areaId = options.areaId ?? MAIN_AREA;
  if (areaId !== MAIN_AREA) return calculateBlock(areaId, options);
  const progress = options.onProgress ?? (() => {});

  let replay = options.redo2023 ? null : readReplay();
  let replayWasRun = false;
  if (!replay) {
    progress(0, "2023 replay");
    replay = computeReplay((d, n) => progress(0.4 * ((d + 1) / n), "2023 replay"));
    replayWasRun = true;
  }

  const loaded = await loadWeather({ today: lima() });
  const summary = runBlock({
    areaId,
    areaName: MAIN_NAME,
    isMainBlock: true,
    terrain: loadMainTerrain(),
    weather: loaded.weather,
    today: lima(),
    pumps: loadPumps(),
    places: loadPlaces(),
    basins: loadBasins(),
    districts: loadDistricts(),
    reports: readReports(),
    validationNow: loadValidationNow(),
    replay2023: replay,
    by: options.by,
    onProgress: (f, label) => progress((replayWasRun ? 0.4 : 0) + f * (replayWasRun ? 0.6 : 1), label),
  });
  writeSummary(areaId, summary);
  return { summary, replayWasRun, weatherNote: loaded.note };
}

/**
 * Another block of the city: its cropped terrain, the same weather, and the places, pumps, reports and basins that fall inside it
 * (the model leaves out what is outside the grid). The 2023 replay and the validation files cover the main block only, so the summary
 * marks the block as not the main one. The status in the registry follows the outcome; a failure keeps the previous summary.
 */
async function calculateBlock(areaId: string, options: CalculateOptions): Promise<CalculateResult> {
  const area = findArea(areaId);
  if (!area) throw new Error(`El bloque ${areaId} no está registrado. Pídalo primero con POST /api/areas.`);
  try {
    if (!terrainReady(areaId)) await cropTerrain(areaId);
    const raw = readTerrainFile(areaId);
    if (!raw) throw new Error(`Falta el relieve del bloque ${areaId}.`);
    const loaded = await loadWeather({ today: lima() });
    const summary = runBlock({
      areaId,
      areaName: area.name,
      isMainBlock: false,
      terrain: terrainFromRaw(raw, `FABDEM V1-2 (terrain-${areaId}.json)`),
      weather: loaded.weather,
      today: lima(),
      pumps: loadPumps(),
      places: loadPlaces(),
      basins: loadBasins(),
      districts: loadDistricts(),
      reports: readReports(),
      validationNow: loadValidationNow(),
      replay2023: null,
      by: options.by,
      onProgress: options.onProgress,
    });
    writeSummary(areaId, summary);
    updateArea(areaId, { status: "modeled", modeledAt: new Date().toISOString(), error: null });
    return { summary, replayWasRun: false, weatherNote: loaded.note };
  } catch (error) {
    updateArea(areaId, { status: "failed", error: (error as Error).message.slice(0, 300) });
    throw error;
  }
}
