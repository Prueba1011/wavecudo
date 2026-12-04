// Validation of one report sent to POST /api/reports (BRIEF.md section 11). Pure: no files, no clock beyond what the caller passes.
import crypto from "node:crypto";
import { isBrigadeCode } from "./brigade-code";
import { PIURA_BOX } from "../model/geo";
import type { ContainerKind, Report, ReportOrigin, ReportType } from "../model/types";

export const MAX_BODY_BYTES = 600_000;
export { PIURA_BOX };

const WIRE_TYPES: Record<string, ReportType> = { charco: "water", recipientes: "containers", seco: "dried" };
const ORIGINS: ReportOrigin[] = ["gps", "map", "brigada", "noticia"];
const CONTAINER_KINDS: ContainerKind[] = ["bucket", "tire", "tank", "other"];
const MAX_CONTAINERS = 30;
const JPEG_PREFIX = "data:image/jpeg;base64,";

export interface ValidReport {
  report: Report;
  /** Bytes of the photo to store, or null. */
  photoBytes: Buffer | null;
}

export type Validation = { ok: true; value: ValidReport } | { ok: false; status: 400; message: string };

const bad = (message: string): Validation => ({ ok: false, status: 400, message });

function isCalendarDate(text: unknown): text is string {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function validateReport(body: unknown, today: string, now: Date = new Date()): Validation {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return bad("El reporte debe ser un objeto JSON.");
  const b = body as Record<string, unknown>;

  const type = typeof b.type === "string" ? WIRE_TYPES[b.type] : undefined;
  if (!type) return bad("Tipo de reporte no válido: use charco, recipientes o seco.");

  if (!finite(b.lat) || !finite(b.lon)) return bad("La ubicación debe ser un número válido.");
  if (b.lat < PIURA_BOX.south || b.lat > PIURA_BOX.north || b.lon < PIURA_BOX.west || b.lon > PIURA_BOX.east) {
    return bad("La ubicación está fuera de Piura.");
  }

  let date = today;
  if (b.date !== undefined && b.date !== null && b.date !== "") {
    if (!isCalendarDate(b.date)) return bad("La fecha no es válida: use AAAA-MM-DD.");
    date = b.date;
  }

  const origin: ReportOrigin = ORIGINS.includes(b.origin as ReportOrigin) ? (b.origin as ReportOrigin) : "map";

  let depthCm: number | null = null;
  if (type === "water") {
    if (!finite(b.depth_cm) || b.depth_cm < 1 || b.depth_cm > 200) return bad("La profundidad debe estar entre 1 y 200 cm.");
    depthCm = Math.round(b.depth_cm * 10) / 10;
  }

  let containers: ContainerKind[] = [];
  if (type === "containers") {
    const list = Array.isArray(b.containers) ? b.containers : [];
    containers = list.filter((c): c is ContainerKind => CONTAINER_KINDS.includes(c as ContainerKind)).slice(0, MAX_CONTAINERS);
    if (containers.length === 0) return bad("Indique al menos un recipiente válido: bucket, tire, tank u other.");
  }

  let photoBytes: Buffer | null = null;
  if (b.photo !== undefined && b.photo !== null && b.photo !== "") {
    if (typeof b.photo !== "string" || !b.photo.startsWith(JPEG_PREFIX)) return bad("La foto debe ser una imagen JPEG.");
    const bytes = Buffer.from(b.photo.slice(JPEG_PREFIX.length), "base64");
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return bad("La foto no es un JPEG válido.");
    photoBytes = bytes;
  }

  let sourceUrl: string | null = null;
  if (b.source_url !== undefined && b.source_url !== null && b.source_url !== "") {
    if (typeof b.source_url !== "string" || !/^https?:\/\/[^\s<>"'`]{4,300}$/.test(b.source_url)) {
      return bad("El enlace debe empezar con http:// o https:// y no tener espacios ni comillas.");
    }
    sourceUrl = b.source_url;
  }

  const note = typeof b.note === "string" ? b.note.replace(/[<>]/g, "").trim().slice(0, 240) : "";

  let precision: number | null = null;
  if (b.precision !== undefined && b.precision !== null) {
    if (!finite(b.precision) || b.precision < 0) return bad("La precisión del GPS no es válida.");
    precision = Math.min(100_000, Math.round(b.precision));
  }

  const approxLocation = b.approx_location === true;
  const approxDepth = b.approx_depth === true;
  // A brigade report counts as a brigade report only with the right code; otherwise it is stored as a resident report.
  const fromBrigade = origin === "brigada" && isBrigadeCode(b.brigade_code);
  const id = crypto.randomBytes(6).toString("hex");

  const report: Report = {
    id,
    type,
    lat: b.lat,
    lon: b.lon,
    date,
    receivedAt: now.toISOString(),
    origin,
    depthCm,
    approxDepth,
    containers,
    photo: photoBytes ? `${id}.jpg` : null,
    sourceUrl,
    note,
    precision,
    approxLocation,
    fromBrigade,
  };
  return { ok: true, value: { report, photoBytes } };
}
