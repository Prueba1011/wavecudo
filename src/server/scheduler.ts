// The scheduler: checks every 15 s whether a calculation is due (BRIEF.md section 5 "When it runs").
// A run is due when the summary is missing or lacks a generation time, is from an earlier Lima date, is more than 6 hours old
// (counted from its generation time), or 2 minutes have passed since the last new report (each new report restarts the wait).
import { limaDate } from "../model/calendar";
import { brigadeCode } from "./brigade-code";
import { currentRun, runCalculation } from "./calc-runner";
import { dataPath, readJson, writeJson } from "./data-dir";
import { today } from "./env";
import { MAIN_AREA, readSummary } from "./summary-store";
import { ensureMosaic } from "./terrain-source";
import { nextToModel, updateArea } from "./areas/registry";
import { modelRequestedAreas } from "./env";
import { checkDailySearch } from "./news/run";

export const CHECK_EVERY_MS = 15_000;
export const REPORT_WAIT_MS = 120_000;
export const STALE_AFTER_MS = 6 * 3_600_000;

export type PendingReason = "missing" | "new_day" | "stale" | "reports";

export interface Pending {
  reason: PendingReason;
  /** Moment the run starts (ms since 1970). */
  runAt: number;
}

interface State {
  lastReportAt: number | null;
  lastRunStart: number | null;
  lastRunEnd: number | null;
  lastFailure: { at: number; message: string } | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __wavecudoScheduler: { timer: NodeJS.Timeout } | undefined;
}

function statePath(): string {
  return dataPath("scheduler.json");
}

function loadState(): State {
  const saved = readJson<Partial<State>>(statePath());
  return {
    lastReportAt: saved?.lastReportAt ?? null,
    lastRunStart: saved?.lastRunStart ?? null,
    lastRunEnd: saved?.lastRunEnd ?? null,
    lastFailure: saved?.lastFailure ?? null,
  };
}

function save(s: State): void {
  writeJson(statePath(), s);
}

/** What is waiting to run, if anything. Pure over the summary, the state and the clock. */
export function evaluate(
  summary: { generatedAt?: string } | null,
  s: Pick<State, "lastReportAt" | "lastRunStart">,
  now: number,
  todayDate: string,
): Pending | null {
  if (!summary || !summary.generatedAt) return { reason: "missing", runAt: now };
  const generated = Date.parse(summary.generatedAt);
  if (Number.isNaN(generated)) return { reason: "missing", runAt: now };
  if (limaDate(generated) < todayDate) return { reason: "new_day", runAt: now };
  if (now - generated > STALE_AFTER_MS) return { reason: "stale", runAt: now };
  if (s.lastReportAt !== null && s.lastReportAt > (s.lastRunStart ?? 0)) {
    return { reason: "reports", runAt: s.lastReportAt + REPORT_WAIT_MS };
  }
  return null;
}

export function pending(now = Date.now()): Pending | null {
  return evaluate(readSummary(MAIN_AREA), loadState(), now, today(now));
}

/** A new report arrived: the 2-minute wait restarts. */
export function noteReport(now = Date.now()): void {
  const s = loadState();
  s.lastReportAt = now;
  save(s);
}

/** Starts a calculation now. Returns false when one is already running. */
export async function startRun(by: string): Promise<boolean> {
  if (currentRun()) return false;
  const s = loadState();
  s.lastRunStart = Date.now();
  save(s);
  void runCalculation(by).then((outcome) => {
    const after = loadState();
    after.lastRunEnd = Date.now();
    after.lastFailure = outcome.ok ? null : { at: Date.now(), message: outcome.error ?? "La calculación falló." };
    save(after);
    if (!outcome.ok && outcome.error !== "busy") console.error(`[wavecudo] calculation failed: ${outcome.error}`);
  });
  return true;
}

export async function check(now = Date.now()): Promise<void> {
  if (currentRun()) return;
  const due = pending(now);
  if (due && due.runAt <= now) {
    await startRun("scheduler");
    return;
  }
  // the main block is fresh: model the next requested block, or refresh a modeled one once a day
  if (!due && modelRequestedAreas()) await modelNextArea(now);
}

/** Models one other block in the worker, one calculation at a time across all blocks (same lock). */
export async function modelNextArea(now = Date.now()): Promise<string | null> {
  if (currentRun()) return null;
  const area = nextToModel((id) => readSummary(id)?.today ?? null, today(now));
  if (!area) return null;
  void runCalculation("scheduler", area.id).then((outcome) => {
    if (!outcome.ok && outcome.error !== "busy") {
      updateArea(area.id, { status: "failed", error: (outcome.error ?? "").slice(0, 300) });
      console.error(`[wavecudo] calculation of ${area.id} failed: ${outcome.error}`);
    }
  });
  return area.id;
}

export function lastFailure(): State["lastFailure"] {
  return loadState().lastFailure;
}

/** Starts the loop once per server process. Also creates the brigade code on the first start. */
export function startScheduler(): void {
  if (globalThis.__wavecudoScheduler) return;
  brigadeCode();
  // the terrain mosaic is downloaded into the data folder on the first start when it is missing from assets/dem and from the data folder
  void ensureMosaic().catch((error: unknown) => console.warn(`[wavecudo] terrain mosaic: ${(error as Error).message}`));
  const timer = setInterval(() => void check().catch((e) => console.error("[wavecudo] scheduler", e)), CHECK_EVERY_MS);
  // the news search: checked every 60 s, it runs once per Lima day at the first check at or after 7:00
  setInterval(() => {
    try {
      checkDailySearch();
    } catch (e) {
      console.error("[wavecudo] news", e);
    }
  }, 60_000);
  globalThis.__wavecudoScheduler = { timer };
  void check().catch((e) => console.error("[wavecudo] scheduler", e));
}