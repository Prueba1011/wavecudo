// The CPU engine: the model's own `runSeason`, in a Web Worker.
import type { DayResults, RunRequest, WaterEngineApi } from "@/gpu/engine";
import type { WorkerIn, WorkerOut } from "./cpu-worker";

export class CpuEngine implements WaterEngineApi {
  readonly kind = "cpu" as const;
  private worker: Worker | null = null;
  private nextId = 1;

  private ensureWorker(): Worker {
    this.worker ??= new Worker(new URL("./cpu-worker.ts", import.meta.url), { type: "module" });
    return this.worker;
  }

  run(request: RunRequest, onProgress?: (done: number, total: number) => void): Promise<DayResults> {
    const worker = this.ensureWorker();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const onMessage = (event: MessageEvent<WorkerOut>) => {
        const message = event.data;
        if (message.id !== id) return;
        if (message.type === "progress") {
          onProgress?.(message.done, message.total);
          return;
        }
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
        if (message.type === "error") reject(new Error(message.message));
        else resolve({ ...message.result, engine: "cpu", runMs: message.runMs });
      };
      const onError = (event: ErrorEvent) => {
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
        reject(new Error(event.message || "El cálculo en la CPU falló."));
      };
      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", onError);
      const message: WorkerIn = { id, request };
      worker.postMessage(message);
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
