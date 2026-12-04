import { json } from "../../../server/http";
import { newsView } from "../../../server/news/view";
import { requireTeam } from "../../../server/team-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The news candidates, their marks, the credits and the last search. Team only. */
export async function GET(request: Request): Promise<Response> {
  const denied = requireTeam(request);
  if (denied) return denied;
  return json(newsView());
}
