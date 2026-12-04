// WebGPU water engine (placeholder until task 4 of spec 4).
import type { DayResults, RunRequest, WaterEngineApi } from "./engine";

export class GpuEngine implements WaterEngineApi {
  readonly kind = "gpu" as const;
  static async create(): Promise<GpuEngine> {
    throw new Error("El motor WebGPU aún no está listo.");
  }
  run(_request: RunRequest): Promise<DayResults> {
    return Promise.reject(new Error("no engine"));
  }
  dispose(): void {}
}
