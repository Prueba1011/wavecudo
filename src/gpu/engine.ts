// The contract of a water engine in the browser. The WebGPU engine and the CPU engine (in a Web Worker) both implement it.
import type { Pump, Report, SeasonResult, TerrainGrid, Weather } from "../model/types";

export type EngineKind = "gpu" | "cpu";

/** One run of the whole weather record: the terrain, the rain, the pumps that run and the reports that correct the map. */
export interface RunRequest {
  terrain: TerrainGrid;
  weather: Weather;
  /** Pumps that run (none for 2023). */
  pumps: Pump[];
  /** Reports that correct the map (none for the model-alone run and for 2023). */
  reports: Report[];
}

/** What a run returns: the per-day depths, the totals and balance errors, how long it took, and which engine did it. */
export interface DayResults extends SeasonResult {
  engine: EngineKind;
  runMs: number;
}

export interface WaterEngineApi {
  readonly kind: EngineKind;
  /** Runs the season. `onProgress` gets (days done, days). Rejects with a Spanish message when the balance fails. */
  run(request: RunRequest, onProgress?: (done: number, total: number) => void): Promise<DayResults>;
  /** Frees the worker or the GPU device. */
  dispose(): void;
}
