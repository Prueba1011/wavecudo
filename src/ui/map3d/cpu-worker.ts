// Runs the CPU water engine of the model in a Web Worker, so the page keeps answering.
import { runSeason } from "@/model/sim-season";
import type { RunRequest } from "@/gpu/engine";

export type WorkerIn = { id: number; request: RunRequest };
export type WorkerOut =
  | { id: number; type: "progress"; done: number; total: number }
  | { id: number; type: "result"; result: ReturnType<typeof runSeason>; runMs: number }
  | { id: number; type: "error"; message: string };

const scope = self as unknown as { onmessage: ((event: MessageEvent<WorkerIn>) => void) | null; postMessage: (message: WorkerOut) => void };

scope.onmessage = (event) => {
  const { id, request } = event.data;
  const started = performance.now();
  try {
    let lastReport = 0;
    const result = runSeason({
      terrain: request.terrain,
      weather: request.weather,
      pumps: request.pumps,
      reports: request.reports,
      onDay: (done, total) => {
        const now = performance.now();
        if (now - lastReport > 80 || done + 1 === total) {
          lastReport = now;
          scope.postMessage({ id, type: "progress", done: done + 1, total });
        }
      },
    });
    scope.postMessage({ id, type: "result", result, runMs: performance.now() - started });
  } catch (error) {
    scope.postMessage({ id, type: "error", message: (error as Error).message });
  }
};
