// Status of every report, and what the model said in each report's own cell (BRIEF.md section 4 "Report status" and "Measuring the model fairly").
import { daysBetween } from "./calendar";
import { cellOf, distanceMeters } from "./terrain";
import { PUDDLE_M } from "./water";
import type { Report, ReportOutcome, ReportStatus, ReportSummary, SeasonResult, TerrainGrid } from "./types";

/** Reports checked against each other within this distance, meters. */
const NEAR_M = 200;
/** A puddle report no longer shows after this many days, a container report after the second number. */
export const PUDDLE_EXPIRES_DAYS = 3;
export const CONTAINERS_EXPIRE_DAYS = 7;
/** Newest reports kept in the summary (the counts of hits use all of them). */
export const MAX_REPORTS = 400;

const sameMeaning = (a: Report, b: Report): boolean => (a.type === "dried") === (b.type === "dried");

function ageOf(report: Report, today: string): number {
  return Math.max(0, daysBetween(report.date, today));
}

export function statusOf(report: Report, all: Report[], today: string): { status: ReportStatus; expiresInDays: number | null } {
  const age = ageOf(report, today);

  // In doubt: a puddle report with a "dried up" report within 200 m dated the same day or later.
  if (report.type === "water") {
    const doubted = all.some(
      (o) => o.type === "dried" && o.date >= report.date && distanceMeters(report.lat, report.lon, o.lat, o.lon) <= NEAR_M,
    );
    if (doubted) return { status: "in_doubt", expiresInDays: null };
  }

  // Expired: a puddle report older than 3 days or a container report older than 7 days. Brigade reports too. Dried reports stay current.
  if (report.type === "water" && age > PUDDLE_EXPIRES_DAYS) return { status: "expired", expiresInDays: null };
  if (report.type === "containers" && age > CONTAINERS_EXPIRE_DAYS) return { status: "expired", expiresInDays: null };

  // Confirmed: from a brigade, or another report within 200 m and one day says the same.
  const confirmed =
    report.fromBrigade ||
    all.some(
      (o) =>
        o !== report &&
        sameMeaning(o, report) &&
        Math.abs(daysBetween(o.date, report.date)) <= 1 &&
        distanceMeters(report.lat, report.lon, o.lat, o.lon) <= NEAR_M,
    );
  const expiresInDays =
    report.type === "water"
      ? PUDDLE_EXPIRES_DAYS + 1 - age
      : report.type === "containers"
        ? CONTAINERS_EXPIRE_DAYS + 1 - age
        : null;
  return { status: confirmed ? "confirmed" : "not_verified", expiresInDays };
}

function outcomeOf(report: Report, depthM: number): ReportOutcome {
  const hasWater = depthM >= PUDDLE_M;
  if (report.type === "water") return hasWater ? "hit" : "missed";
  return hasWater ? "false_alarm" : "hit";
}

export interface ReportAnalysisInput {
  reports: Report[];
  today: string;
  terrain: TerrainGrid;
  /** The corrected run, with `modelSaid` captured before each report was applied. */
  corrected: SeasonResult;
  /** The model-alone run (pumps, zero reports). */
  alone: SeasonResult;
  zoneOfCell: (cell: number) => string | null;
}

export function analyzeReports(input: ReportAnalysisInput): ReportSummary[] {
  const { reports, today, terrain, corrected, alone } = input;
  const dayIndex = new Map<string, number>();
  corrected.dates.forEach((d, i) => dayIndex.set(d, i));

  const newest = [...reports].sort((a, b) => (a.date === b.date ? (a.receivedAt < b.receivedAt ? 1 : -1) : a.date < b.date ? 1 : -1));

  return newest.map((r): ReportSummary => {
    const cell = cellOf(terrain, r.lat, r.lon);
    const day = dayIndex.get(r.date);
    const judged = r.type !== "containers" && !r.approxLocation && cell >= 0 && day !== undefined;
    const { status, expiresInDays } = statusOf(r, reports, today);

    let aloneCm: number | null = null;
    let modelSaidCm: number | null = null;
    let outcomeAlone: ReportOutcome | null = null;
    let outcomeWithReports: ReportOutcome | null = null;
    if (judged && day !== undefined) {
      const aloneM = r.type === "water" ? alone.maxDepth[day][cell] : alone.endDepth[day][cell];
      aloneCm = round1(aloneM * 100);
      outcomeAlone = outcomeOf(r, aloneM);
      const said = corrected.modelSaid.get(r.id);
      if (said) {
        const saidCm = r.type === "water" ? said.maxCm : said.endCm;
        modelSaidCm = round1(saidCm);
        outcomeWithReports = outcomeOf(r, saidCm / 100);
      }
    }
    return {
      id: r.id,
      type: r.type,
      lat: r.lat,
      lon: r.lon,
      date: r.date,
      origin: r.origin,
      fromBrigade: r.fromBrigade,
      depthCm: r.type === "water" ? r.depthCm : null,
      approxDepth: r.approxDepth,
      containers: r.containers,
      photo: r.photo,
      sourceUrl: r.sourceUrl,
      note: r.note,
      approxLocation: r.approxLocation,
      zone: cell >= 0 ? input.zoneOfCell(cell) : null,
      status,
      expiresInDays,
      modelSaidCm,
      aloneCm,
      judged,
      outcomeAlone,
      outcomeWithReports,
    };
  });
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
