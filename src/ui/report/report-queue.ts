// Reports that could not be sent wait on the phone and are retried on load and when the connection returns.
// On a retry, 429 and 5xx answers stay queued and other errors count as rejected. When the phone is out of storage the report is not kept.
export interface ReportPayload {
  type: "charco" | "recipientes" | "seco";
  lat: number;
  lon: number;
  date: string;
  origin: "gps" | "map" | "brigada" | "noticia";
  depth_cm?: number;
  approx_depth?: boolean;
  containers?: string[];
  photo?: string;
  source_url?: string;
  note?: string;
  precision?: number;
  brigade_code?: string;
  approx_location?: boolean;
}

const QUEUE_KEY = "wavecudo.queue";
const REJECTED_KEY = "wavecudo.rejected";
export const QUEUE_EVENT = "wavecudo-queue";

function load(key: string): ReportPayload[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as ReportPayload[]) : [];
  } catch {
    return [];
  }
}

function changed(): void {
  window.dispatchEvent(new Event(QUEUE_EVENT));
}

export function waitingCount(): number {
  return load(QUEUE_KEY).length;
}

export function rejectedCount(): number {
  try {
    return Number(localStorage.getItem(REJECTED_KEY) ?? "0") || 0;
  } catch {
    return 0;
  }
}

/** Keeps a report on the phone. Returns false when the phone has no space left. */
export function enqueue(payload: ReportPayload): boolean {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify([...load(QUEUE_KEY), payload]));
    changed();
    return true;
  } catch {
    return false;
  }
}

export type SendResult = { kind: "sent"; report: unknown } | { kind: "rejected"; status: number; message: string } | { kind: "retry" };

/** Sends one report. Network errors and server errors other than 400 and 413 ask the caller to keep it for later. */
/** Tells the other open tabs of the app (the 3D map) that a report was sent, so they simulate again without waiting for their next check. */
function announceReport(): void {
  try {
    const channel = new BroadcastChannel("wavecudo");
    channel.postMessage("report");
    channel.close();
  } catch {
    // no BroadcastChannel: the other tabs find the report on their next check
  }
}
export async function sendReport(payload: ReportPayload): Promise<SendResult> {
  try {
    const response = await fetch("/api/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 201) {
      announceReport();
      return { kind: "sent", report: (await response.json()).report };
    }
    if (response.status === 400 || response.status === 413) {
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      return { kind: "rejected", status: response.status, message: body.error ?? String(response.status) };
    }
    return { kind: "retry" };
  } catch {
    return { kind: "retry" };
  }
}

let flushing = false;

/** Tries the waiting reports once each. */
export async function flushQueue(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    const waiting = load(QUEUE_KEY);
    const stay: ReportPayload[] = [];
    let rejected = rejectedCount();
    for (const payload of waiting) {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30_000),
      }).catch(() => null);
      if (!response) stay.push(payload);
      else if (response.status === 201) continue;
      else if (response.status === 429 || response.status >= 500) stay.push(payload);
      else rejected++;
    }
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(stay));
      localStorage.setItem(REJECTED_KEY, String(rejected));
    } catch {
      // storage is full; the next try starts again from what is saved
    }
    changed();
  } finally {
    flushing = false;
  }
}