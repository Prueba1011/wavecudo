// The season in the browser: water from an engine, then the mosquito chain and the measurement with the shared model code.
import type { DayResults, WaterEngineApi } from "@/gpu/engine";
import { computeBlock, type BlockComputation } from "@/model/run";
import { limaDate } from "@/model/calendar";
import { runMosquitoes, type MosquitoSeason } from "@/model/mosquito";
import { runReplay2023 } from "@/model/replay2023";
import { findRiver, smoothTerrain } from "@/model/terrain";
import type { Replay2023, Weather } from "@/model/types";
import type { MapInputs } from "./inputs";

export type Mode = "now" | "2023";

/** The two water runs of Now mode: the model alone (pumps, no reports) and the run corrected by the reports. */
export interface NowWater {
  alone: DayResults;
  corrected: DayResults;
}

export async function runNowWater(engine: WaterEngineApi, inputs: MapInputs, onProgress?: (fraction: number) => void): Promise<NowWater> {
  const { terrain, weatherNow: weather, pumps, reports } = inputs;
  const alone = await engine.run({ terrain, weather, pumps, reports: [] }, (d, n) => onProgress?.(0.5 * (d / n)));
  const corrected = await engine.run({ terrain, weather, pumps, reports }, (d, n) => onProgress?.(0.5 + 0.5 * (d / n)));
  return { alone, corrected };
}

/** The 2023 replay: the rain alone, no pumps, no reports. */
export function run2023Water(engine: WaterEngineApi, inputs: MapInputs, onProgress?: (fraction: number) => void): Promise<DayResults> {
  return engine.run({ terrain: inputs.terrain, weather: inputs.weather2023, pumps: [], reports: [] }, (d, n) => onProgress?.(d / n));
}

/** "Today" of the page: the summary's day when there is one, so both show the same figures, else the Lima date. */
export function todayOf(inputs: MapInputs): string {
  return inputs.summary?.today ?? limaDate();
}

export interface NowAnalysis extends BlockComputation {
  weather: Weather;
}

/** The mosquito chain, zones, hits and measurement of Now mode, on the water an engine computed. */
export function analyzeNow(inputs: MapInputs, water: NowWater): NowAnalysis {
  const computation = computeBlock({
    areaId: inputs.blockId,
    areaName: inputs.summary?.area.name ?? inputs.areaName,
    isMainBlock: inputs.blockId === "b0_0",
    terrain: inputs.terrain,
    weather: inputs.weatherNow,
    today: todayOf(inputs),
    pumps: inputs.pumps,
    places: inputs.places,
    basins: inputs.basins,
    districts: inputs.districts,
    reports: inputs.reports,
    validationNow: inputs.validationNow,
    replay2023: inputs.summary?.replay2023 ?? null,
    by: "browser",
    water: { alone: water.alone, corrected: water.corrected },
  });
  return { ...computation, weather: inputs.weatherNow };
}

export interface Analysis2023 {
  season: DayResults;
  mosquito: MosquitoSeason;
  replay: Replay2023;
  river: Uint8Array;
}

/** The mosquitoes and the measurement of the 2023 replay, on the water an engine computed. */
export function analyze2023(inputs: MapInputs, season: DayResults): Analysis2023 {
  const river = findRiver(inputs.terrain);
  const mosquito = runMosquitoes(season.endDepth, river, inputs.weather2023.meanTemp);
  const replay = runReplay2023({
    terrain: inputs.terrain,
    river,
    smooth: smoothTerrain(inputs.terrain),
    weather2023: inputs.weather2023,
    validation: inputs.validation2023,
    basins: inputs.basins,
    computedAt: new Date().toISOString(),
    season,
    mosquito,
  });
  return { season, mosquito, replay, river };
}
