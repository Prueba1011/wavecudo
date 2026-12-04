import { dataPath, writeAtomic } from "../../../server/data-dir";
import { today } from "../../../server/env";
import { clientAddress, fail, json } from "../../../server/http";
import { allowed, record } from "../../../server/rate-limit";
import { toApiReport } from "../../../server/reports-api";
import { MAX_BODY_BYTES, validateReport } from "../../../server/reports-validate";
import { appendReport, readReports } from "../../../server/reports-store";
import { noteReport } from "../../../server/scheduler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIMIT = 40;
const WINDOW_MS = 10 * 60_000;

/** All reports. The photos are served separately. */
export async function GET(): Promise<Response> {
  return json({ reports: readReports().map(toApiReport) });
}

export async function POST(request: Request): Promise<Response> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return fail(413, "El reporte es demasiado grande.");
  const text = await request.text();
  if (text.length === 0 || Buffer.byteLength(text) > MAX_BODY_BYTES) {
    return fail(text.length === 0 ? 413 : 413, text.length === 0 ? "El reporte está vacío." : "El reporte es demasiado grande.");
  }

  const address = clientAddress(request);
  if (!allowed("reports", address, LIMIT, WINDOW_MS)) {
    return fail(429, "Demasiados reportes desde esta conexión: espere unos minutos.");
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(400, "El reporte no es un JSON válido.");
  }

  const result = validateReport(body, today());
  if (!result.ok) return fail(result.status, result.message);
  const { report, photoBytes } = result.value;

  if (photoBytes && report.photo) writeAtomic(dataPath("photos", report.photo), photoBytes);
  appendReport(report);
  record("reports", address);
  noteReport();
  return json({ report: toApiReport(report) }, 201);
}