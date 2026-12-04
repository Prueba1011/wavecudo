"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Summary } from "@/model/types";
import { fetchJson, HttpError } from "../lib/fetch";
import { chosenArea, rememberArea } from "../lib/storage";

export type SummaryState =
  | { phase: "loading"; slow: boolean }
  | { phase: "calculating" }
  | { phase: "error" }
  | { phase: "ready"; summary: Summary };

/**
 * Reads the daily summary of a block: the one asked for, else the block chosen on the device (?area=, then the remembered one).
 * While the chosen block has no summary yet, it falls back to the main block. After 8 s of loading, `slow` turns on.
 */
export function useSummary(asked?: string): SummaryState & { reload: () => void } {
  const [state, setState] = useState<SummaryState>({ phase: "loading", slow: false });
  const [tick, setTick] = useState(0);
  const [area, setArea] = useState<string | null>(asked ?? null);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!asked) setArea(chosenArea());
  }, [asked]);

  useEffect(() => {
    if (!area) return;
    let cancelled = false;
    setState({ phase: "loading", slow: false });
    slowTimer.current = setTimeout(() => {
      setState((s) => (s.phase === "loading" ? { phase: "loading", slow: true } : s));
    }, 8000);
    fetchJson<Summary>(`/data/summary/${area}`)
      .then((summary) => {
        if (!cancelled) setState({ phase: "ready", summary });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const missing = error instanceof HttpError && error.status === 404;
        if (missing && area !== "b0_0" && !asked) {
          rememberArea("b0_0");
          setArea("b0_0");
          return;
        }
        setState(missing ? { phase: "calculating" } : { phase: "error" });
      })
      .finally(() => {
        if (slowTimer.current) clearTimeout(slowTimer.current);
      });
    return () => {
      cancelled = true;
      if (slowTimer.current) clearTimeout(slowTimer.current);
    };
  }, [area, asked, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { ...state, reload };
}

export interface ServerStatus {
  last: { at: string; seconds: number; reports_used: number; today: string } | null;
  pending: { reason: string; in_seconds: number } | null;
  running: { by: string; fraction: number } | null;
}

/** The calculation status, checked every 20 s. */
export function useServerStatus(): ServerStatus | null {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = (): void => {
      fetchJson<ServerStatus>("/api/status", { retries: 0, timeoutMs: 8000 })
        .then((s) => {
          if (!cancelled) setStatus(s);
        })
        .catch(() => undefined);
    };
    load();
    const id = setInterval(load, 20_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);
  return status;
}

export interface AreaInfo {
  id: string;
  name: { es: string; en: string };
  status: "requested" | "modeled" | "failed";
  bounds: { north: number; south: number; west: number; east: number };
  terrainReady: boolean;
  hasSummary: boolean;
}

/** The blocks of the city from GET /api/areas. `reload` asks again (after a request). */
export function useAreas(): { areas: AreaInfo[]; reload: () => void } {
  const [areas, setAreas] = useState<AreaInfo[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    fetchJson<{ areas: AreaInfo[] }>("/api/areas", { retries: 1, timeoutMs: 8000 })
      .then((body) => {
        if (!cancelled) setAreas(body.areas);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { areas, reload };
}
