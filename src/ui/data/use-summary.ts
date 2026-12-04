"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Summary } from "@/model/types";
import { fetchJson, HttpError } from "../lib/fetch";

export type SummaryState =
  | { phase: "loading"; slow: boolean }
  | { phase: "calculating" }
  | { phase: "error" }
  | { phase: "ready"; summary: Summary };

/** Reads the daily summary of a block. After 8 s of loading, `slow` turns on. */
export function useSummary(area = "b0_0"): SummaryState & { reload: () => void } {
  const [state, setState] = useState<SummaryState>({ phase: "loading", slow: false });
  const [tick, setTick] = useState(0);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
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
        setState(error instanceof HttpError && error.status === 404 ? { phase: "calculating" } : { phase: "error" });
      })
      .finally(() => {
        if (slowTimer.current) clearTimeout(slowTimer.current);
      });
    return () => {
      cancelled = true;
      if (slowTimer.current) clearTimeout(slowTimer.current);
    };
  }, [area, tick]);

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