import { currentRun } from "../../../server/calc-runner";
import { json } from "../../../server/http";
import { lastFailure, pending } from "../../../server/scheduler";
import { MAIN_AREA, readSummary } from "../../../server/summary-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The last calculation, a pending one, and whether one is running. */
export async function GET(): Promise<Response> {
  const now = Date.now();
  const summary = readSummary(MAIN_AREA);
  const wait = pending(now);
  const run = currentRun();
  const failure = lastFailure();
  return json({
    last: summary
      ? {
          at: summary.generatedAt,
          seconds: summary.calculation.seconds,
          reports_used: summary.calculation.reportsApplied,
          reports_total: summary.calculation.reportsTotal,
          by: summary.calculation.by,
          today: summary.today,
        }
      : null,
    pending: wait ? { reason: wait.reason, in_seconds: Math.max(0, Math.round((wait.runAt - now) / 1000)) } : null,
    running: run ? { by: run.by, since: new Date(run.startedAt).toISOString(), fraction: run.fraction, label: run.label } : null,
    last_failure: failure ? { at: new Date(failure.at).toISOString(), message: failure.message } : null,
  });
}