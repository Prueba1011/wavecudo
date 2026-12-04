import { fail, json } from "../../../server/http";
import { startRun } from "../../../server/scheduler";
import { requireTeam } from "../../../server/team-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Runs a calculation now. Team only. */
export async function POST(request: Request): Promise<Response> {
  const denied = requireTeam(request);
  if (denied) return denied;
  const started = await startRun("team");
  return started ? json({ started: true }, 202) : fail(409, "Ya hay una calculación en curso.");
}