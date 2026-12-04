import { fail, json } from "../../../../server/http";
import { firecrawlReady } from "../../../../server/news/firecrawl";
import { startSearch, type Period } from "../../../../server/news/run";
import { newsView } from "../../../../server/news/view";
import { requireTeam } from "../../../../server/team-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Starts a news search ({period: "qdr:d" | "qdr:w"}). 202 while it runs, also when one was already running. Team only. */
export async function POST(request: Request): Promise<Response> {
  const denied = requireTeam(request);
  if (denied) return denied;
  let body: { period?: unknown } = {};
  try {
    const text = await request.text();
    body = text ? (JSON.parse(text) as typeof body) : {};
  } catch {
    return fail(400, "El pedido no es un JSON válido.");
  }
  const period: Period = body.period === "qdr:w" ? "qdr:w" : "qdr:d";
  if (body.period !== undefined && body.period !== "qdr:d" && body.period !== "qdr:w") return fail(400, "El periodo debe ser qdr:d o qdr:w.");
  if (!firecrawlReady()) return fail(400, "La búsqueda de noticias está apagada: falta la clave de Firecrawl.");
  const started = startSearch(period);
  return json({ started, ...newsView() }, 202);
}
