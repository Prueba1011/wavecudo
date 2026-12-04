// Runs one calculation in a worker thread, one at a time, guarded by a lock file in the data folder, and stops it after 900 s.
import fs from "node:fs";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { dataPath, writeAtomic } from "./data-dir";

export const RUN_TIMEOUT_MS = 900_000;

export interface RunOutcome {
  ok: boolean;
  /** "busy" when another calculation was already running. */
  error?: string;
  seconds?: number;
}

interface RunInfo {
  by: string;
  startedAt: number;
  fraction: number;
  label: string;
}

declare global {
  // eslint-disable-next-line no-var
  var __wavecudoRun: RunInfo | null | undefined;
}

function lockPath(): string {
  return dataPath("calc.lock");
}

/** The calculation that is running now, or null. */
export function currentRun(): RunInfo | null {
  return globalThis.__wavecudoRun ?? null;
}

/** True when a lock file of another live run exists. A lock older than the timeout, or whose process is gone, is stale and removed. */
function lockedByAnother(): boolean {
  let lock: { pid: number; startedAt: number } | null = null;
  try {
    lock = JSON.parse(fs.readFileSync(lockPath(), "utf8"));
  } catch {
    return false;
  }
  if (!lock) return false;
  const stale = Date.now() - lock.startedAt > RUN_TIMEOUT_MS + 30_000;
  let alive = false;
  try {
    process.kill(lock.pid, 0);
    alive = true;
  } catch {
    alive = false;
  }
  if (stale || !alive) {
    fs.rmSync(lockPath(), { force: true });
    return false;
  }
  if (lock.pid === process.pid && currentRun() === null) {
    // a lock of our own process with no run in progress is left over
    fs.rmSync(lockPath(), { force: true });
    return false;
  }
  return true;
}

function workerPath(): string {
  const file = path.join(/*turbopackIgnore: true*/ process.cwd(), "dist", "calc-worker.mjs");
  if (!fs.existsSync(file)) throw new Error("Falta dist/calc-worker.mjs: ejecute `npm run build:worker`.");
  return file;
}

export function runCalculation(by: string, areaId?: string): Promise<RunOutcome> {
  if (currentRun() || lockedByAnother()) return Promise.resolve({ ok: false, error: "busy" });
  let worker: Worker;
  try {
    worker = new Worker(workerPath(), { workerData: { by, areaId } });
  } catch (error) {
    return Promise.resolve({ ok: false, error: (error as Error).message });
  }
  const info: RunInfo = { by, startedAt: Date.now(), fraction: 0, label: "start" };
  globalThis.__wavecudoRun = info;
  writeAtomic(lockPath(), JSON.stringify({ pid: process.pid, startedAt: info.startedAt, by }));

  return new Promise<RunOutcome>((resolve) => {
    let settled = false;
    const finish = (outcome: RunOutcome): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      globalThis.__wavecudoRun = null;
      fs.rmSync(lockPath(), { force: true });
      resolve(outcome);
    };
    const timer = setTimeout(() => {
      void worker.terminate();
      finish({ ok: false, error: "La calculación pasó de 900 s y se detuvo." });
    }, RUN_TIMEOUT_MS);
    worker.on("message", (m: { type: string; fraction?: number; label?: string; message?: string; seconds?: number }) => {
      if (m.type === "progress") {
        info.fraction = m.fraction ?? info.fraction;
        info.label = m.label ?? info.label;
      } else if (m.type === "done") {
        finish({ ok: true, seconds: m.seconds });
      } else if (m.type === "error") {
        finish({ ok: false, error: m.message ?? "La calculación falló." });
      }
    });
    worker.on("error", (error) => finish({ ok: false, error: error.message }));
    worker.on("exit", (code) => finish({ ok: false, error: `La calculación terminó sin resultado (código ${code}).` }));
  });
}