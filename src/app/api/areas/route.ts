import { clientAddress, fail, json } from "../../../server/http";
import { allowed, record } from "../../../server/rate-limit";
import { listAreas, prepareArea, viewOf } from "../../../server/areas/api";
import { findArea, requestArea } from "../../../server/areas/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIMIT = 5;
const WINDOW_MS = 10 * 60_000;

/** The blocks of the city, their status and whether their terrain is ready. */
export async function GET(): Promise<Response> {
  return json({ areas: listAreas() });
}

/** Asks for the block that holds a point: 201 with the new block, or with the block already registered. */
export async function POST(request: Request): Promise<Response> {
  let body: { lat?: unknown; lon?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return fail(400, "El pedido no es un JSON válido.");
  }
  const lat = Number(body?.lat);
  const lon = Number(body?.lon);
  if (typeof body?.lat !== "number" || typeof body?.lon !== "number" || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return fail(400, "Faltan lat y lon (números).");
  }
  const address = clientAddress(request);
  if (!allowed("areas", address, LIMIT, WINDOW_MS)) {
    return fail(429, "Demasiados pedidos de áreas desde esta conexión: espere unos minutos.");
  }
  const outcome = requestArea(lat, lon);
  if (!outcome.ok) return fail(outcome.status, outcome.message);
  record("areas", address);
  try {
    await prepareArea(outcome.area.id);
  } catch (error) {
    console.warn(`[wavecudo] terrain of ${outcome.area.id}: ${(error as Error).message}`);
  }
  return json({ area: viewOf(findArea(outcome.area.id) ?? outcome.area), created: outcome.created }, 201);
}
