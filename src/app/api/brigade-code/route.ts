import { brigadeCode } from "../../../server/brigade-code";
import { json } from "../../../server/http";
import { requireTeam } from "../../../server/team-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The brigade code. Team only: it is the only route that ever sends it. */
export async function GET(request: Request): Promise<Response> {
  const denied = requireTeam(request);
  if (denied) return denied;
  return json({ code: brigadeCode() });
}
