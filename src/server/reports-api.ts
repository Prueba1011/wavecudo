// What the reports API sends and accepts, in the wire format of BRIEF.md section 11 (English snake_case names, Spanish type values).
import type { Report, ReportType } from "../model/types";

const WIRE: Record<ReportType, string> = { water: "charco", containers: "recipientes", dried: "seco" };

export interface ApiReport {
  id: string;
  type: string;
  lat: number;
  lon: number;
  date: string;
  received_at: string;
  origin: string;
  depth_cm: number | null;
  approx_depth: boolean;
  containers: string[];
  /** Address of the photo, or null. The photo itself is served separately. */
  photo_url: string | null;
  source_url: string | null;
  note: string;
  precision: number | null;
  approx_location: boolean;
  /** True when a brigade report carried the right code. The code itself is never sent. */
  from_brigade: boolean;
}

export function toApiReport(r: Report): ApiReport {
  return {
    id: r.id,
    type: WIRE[r.type],
    lat: r.lat,
    lon: r.lon,
    date: r.date,
    received_at: r.receivedAt,
    origin: r.origin,
    depth_cm: r.depthCm,
    approx_depth: r.approxDepth,
    containers: r.containers,
    photo_url: r.photo ? `/data/photos/${r.photo}` : null,
    source_url: r.sourceUrl,
    note: r.note,
    precision: r.precision,
    approx_location: r.approxLocation,
    from_brigade: r.fromBrigade,
  };
}