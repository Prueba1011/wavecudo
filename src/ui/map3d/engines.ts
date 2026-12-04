// Chooses the water engine: WebGPU when the browser has it, else the CPU engine in a worker.
import type { EngineKind, WaterEngineApi } from "@/gpu/engine";
import { CpuEngine } from "./cpu-engine";

export type EngineChoice = "auto" | "cpu";

export interface ChosenEngine {
  engine: WaterEngineApi;
  /** Why the CPU engine is used, when it is: no WebGPU in this browser, or the visitor asked for it. */
  cpuReason: "asked" | "no-webgpu" | "gpu-failed" | null;
}

export function engineChoiceFrom(search: URLSearchParams): EngineChoice {
  return search.get("engine") === "cpu" ? "cpu" : "auto";
}

/** Tries to open a GPU engine. Returns null when WebGPU is missing or the device cannot be opened. */
async function tryGpu(): Promise<WaterEngineApi | null> {
  if (typeof navigator === "undefined" || !("gpu" in navigator)) return null;
  try {
    const { GpuEngine } = await import("@/gpu/water-gpu");
    return await GpuEngine.create();
  } catch {
    return null;
  }
}

export async function chooseEngine(choice: EngineChoice): Promise<ChosenEngine> {
  if (choice === "cpu") return { engine: new CpuEngine(), cpuReason: "asked" };
  const hasApi = typeof navigator !== "undefined" && "gpu" in navigator;
  const gpu = await tryGpu();
  if (gpu) return { engine: gpu, cpuReason: null };
  return { engine: new CpuEngine(), cpuReason: hasApi ? "gpu-failed" : "no-webgpu" };
}

export async function createCpuEngine(): Promise<WaterEngineApi> {
  return new CpuEngine();
}

export function engineLabelKey(kind: EngineKind): "map3d.engine.gpu" | "map3d.engine.cpu" {
  return kind === "gpu" ? "map3d.engine.gpu" : "map3d.engine.cpu";
}
