import { fail, json } from "../../../../server/http";
import { hideAllMarked, review, type ReviewAction } from "../../../../server/news/review";
import { newsView } from "../../../../server/news/view";
import { requireTeam } from "../../../../server/team-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTIONS: ReviewAction[] = ["approve", "hide", "undo"];

/** {id, action: "approve" | "hide" | "undo", lat?, lon?}, or {action: "hide_marked"}. Team only. */
export async function POST(request: Request): Promise<Response> {
  const denied = requireTeam(request);
  if (denied) return denied;
  let body: { id?: unknown; action?: unknown; lat?: unknown; lon?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return fail(400, "El pedido no es un JSON válido.");
  }
  if (body?.action === "hide_marked") return json({ hidden: hideAllMarked(), ...newsView() });
  if (typeof body?.id !== "string" || !ACTIONS.includes(body.action as ReviewAction)) {
    return fail(400, "Indique el candidato (id) y la acción: approve, hide o undo.");
  }
  let point: { lat: number; lon: number } | undefined;
  if (body.lat !== undefined || body.lon !== undefined) {
    if (typeof body.lat !== "number" || typeof body.lon !== "number" || !Number.isFinite(body.lat) || !Number.isFinite(body.lon)) {
      return fail(400, "La ubicación debe ser un número válido.");
    }
    point = { lat: body.lat, lon: body.lon };
  }
  const outcome = review(body.id, body.action as ReviewAction, point);
  if (!outcome.ok) return fail(outcome.status, outcome.message);
  return json({ candidate: outcome.candidate, ...newsView() });
}
