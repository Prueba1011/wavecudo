// What a brigade stop sends (BRIEF.md section 6, "Brigade"): a water report when the depth is above 0, a "dried up" report only when None is chosen,
// the GPS is inside the zone and the zone had water or a puddle report, and a containers report when any were counted.
import type { ContainerKind, ZoneSummary } from "@/model/types";
import type { ReportPayload } from "../report/report-queue";

export interface StopAnswers {
  /** null = not answered yet, 0 = None. */
  depthCm: number | null;
  counters: Record<ContainerKind, number>;
  actions: { removed: boolean; fumigated: boolean; warned: boolean };
}

export interface Fix {
  lat: number;
  lon: number;
  accuracy: number;
}

export function insideZone(zone: ZoneSummary, fix: { lat: number; lon: number } | null): boolean {
  if (!fix) return false;
  const b = zone.bounds;
  return fix.lat <= b.north && fix.lat >= b.south && fix.lon >= b.west && fix.lon <= b.east;
}

export const CONTAINER_ORDER: ContainerKind[] = ["bucket", "tire", "tank", "other"];

export function totalContainers(counters: Record<ContainerKind, number>): number {
  return CONTAINER_ORDER.reduce((sum, k) => sum + counters[k], 0);
}

export interface BuildInput {
  zone: ZoneSummary;
  answers: StopAnswers;
  fix: Fix | null;
  /** Today's date (the report date) and the date of the route. */
  today: string;
  routeDate: string;
  brigade: string;
  code: string;
  /** True when the zone has a puddle report of the last days. */
  hasPuddleReport: boolean;
  /** Words for the actions done, in the visitor's language. */
  actionWords: { removed: string; fumigated: string; warned: string };
  zoneCenterNote: string;
}

export function buildBrigadeReports(input: BuildInput): ReportPayload[] {
  const { zone, answers, fix } = input;
  const inside = insideZone(zone, fix);
  // when the GPS fix is missing or outside the zone, the report goes to the zone center and counts for priorities only
  const point = inside && fix ? { lat: fix.lat, lon: fix.lon } : { lat: zone.center.lat, lon: zone.center.lon };
  const approx = !inside;

  const done = [answers.actions.removed ? input.actionWords.removed : "", answers.actions.fumigated ? input.actionWords.fumigated : "", answers.actions.warned ? input.actionWords.warned : ""].filter(Boolean);
  const note = [input.brigade, input.routeDate, ...done, approx ? input.zoneCenterNote : ""].filter((part) => part.length > 0).join(" · ");

  const base = {
    lat: point.lat,
    lon: point.lon,
    date: input.today,
    origin: "brigada" as const,
    brigade_code: input.code || undefined,
    note,
    precision: inside && fix ? Math.round(fix.accuracy) : undefined,
    approx_location: approx ? true : undefined,
  };

  const reports: ReportPayload[] = [];
  if (answers.depthCm !== null && answers.depthCm > 0) reports.push({ ...base, type: "charco", depth_cm: answers.depthCm });
  if (answers.depthCm === 0 && inside && (zone.deepestCmToday >= 2 || input.hasPuddleReport)) reports.push({ ...base, type: "seco" });
  const containers = CONTAINER_ORDER.flatMap((k) => Array.from({ length: answers.counters[k] }, () => k));
  if (containers.length > 0) reports.push({ ...base, type: "recipientes", containers: containers.slice(0, 30) });
  return reports;
}
