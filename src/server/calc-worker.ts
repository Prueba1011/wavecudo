// Entry of the worker thread that runs one calculation, so the server keeps answering while it runs.
// Built to dist/calc-worker.mjs by `npm run build:worker`.
import { parentPort, workerData } from "node:worker_threads";
import { calculate } from "./calculate";

const port = parentPort;
if (!port) throw new Error("calc-worker must run as a worker thread");

let lastSent = 0;
calculate({
  by: String(workerData?.by ?? "server"),
  areaId: typeof workerData?.areaId === "string" ? workerData.areaId : undefined,
  onProgress: (fraction, label) => {
    const now = Date.now();
    if (now - lastSent < 500 && fraction < 1) return;
    lastSent = now;
    port.postMessage({ type: "progress", fraction, label });
  },
})
  .then((result) => port.postMessage({ type: "done", seconds: result.summary.calculation.seconds }))
  .catch((error: unknown) => port.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) }));