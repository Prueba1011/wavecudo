// The team's review of a candidate: approve (it becomes a report of origin noticia), hide, or undo (back to pending).
// Approve and undo ask for a recalculation with the usual 2-minute wait.
import { blockBounds } from "../../model/blocks";
import { today } from "../env";
import { appendReport, readReports, writeAllReports } from "../reports-store";
import { validateReport } from "../reports-validate";
import { noteReport } from "../scheduler";
import { readCandidates, writeCandidates, type Candidate } from "./candidates";

export type ReviewAction = "approve" | "hide" | "undo";

export type ReviewOutcome = { ok: true; candidate: Candidate } | { ok: false; status: number; message: string };

const DEFAULT_DEPTH_CM = 30;

function insideBlock(lat: number, lon: number): boolean {
  const b = blockBounds(0, 0);
  return lat <= b.north && lat >= b.south && lon >= b.west && lon <= b.east;
}

function removeReport(reportId: string | null): void {
  if (!reportId) return;
  const all = readReports();
  const left = all.filter((r) => r.id !== reportId);
  if (left.length !== all.length) writeAllReports(left);
}

export function review(id: string, action: ReviewAction, point?: { lat: number; lon: number }): ReviewOutcome {
  const list = readCandidates();
  const i = list.findIndex((c) => c.id === id);
  if (i < 0) return { ok: false, status: 404, message: "No existe ese candidato." };
  const c = { ...list[i] };
  const now = new Date().toISOString();

  if (action === "approve") {
    if (c.status === "approved") return { ok: false, status: 409, message: "Ese candidato ya está aprobado." };
    const lat = point?.lat ?? c.lat;
    const lon = point?.lon ?? c.lon;
    if (lat === null || lon === null || lat === undefined || lon === undefined) {
      return { ok: false, status: 400, message: "Ese candidato no tiene ubicación: márquelo en el mapa." };
    }
    if (!insideBlock(lat, lon)) return { ok: false, status: 400, message: "El punto queda fuera del área modelada." };
    const body: Record<string, unknown> = {
      type: c.type === "dried" ? "seco" : "charco",
      lat,
      lon,
      date: c.date,
      origin: "noticia",
      source_url: c.sourceUrl,
      note: `${c.place}: ${c.quote}`.slice(0, 240),
    };
    if (c.type === "water") {
      body.depth_cm = c.depthCm ?? DEFAULT_DEPTH_CM;
      body.approx_depth = c.depthCm === null;
    }
    const valid = validateReport(body, today());
    if (!valid.ok) return { ok: false, status: valid.status, message: valid.message };
    removeReport(c.reportId);
    appendReport(valid.value.report);
    Object.assign(c, { status: "approved", lat, lon, reportId: valid.value.report.id, decidedAt: now });
    noteReport();
  } else if (action === "hide") {
    const hadReport = c.reportId !== null;
    removeReport(c.reportId);
    Object.assign(c, { status: "hidden", reportId: null, decidedAt: now });
    if (hadReport) noteReport();
  } else {
    const hadReport = c.reportId !== null;
    removeReport(c.reportId);
    Object.assign(c, { status: "pending", reportId: null, decidedAt: now });
    // a point the team gave is part of the decision: undo forgets it when Nominatim had not located the place
    if (c.locatedAs === null) Object.assign(c, { lat: null, lon: null });
    if (hadReport || list[i].status !== "pending") noteReport();
  }
  // read again just before writing, so a search that merged meanwhile is not lost
  const fresh = readCandidates();
  const j = fresh.findIndex((x) => x.id === id);
  if (j >= 0) fresh[j] = c;
  writeCandidates(fresh);
  return { ok: true, candidate: c };
}

/** Hides every pending candidate that carries a mark. */
export function hideAllMarked(): number {
  let n = 0;
  for (const c of readCandidates()) {
    if (c.status === "pending" && c.marks.length > 0) {
      const r = review(c.id, "hide");
      if (r.ok) n++;
    }
  }
  return n;
}
