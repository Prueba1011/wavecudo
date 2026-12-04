"use client";
// Reads the satellite radar lazily: nothing is requested until `load` is called (a layer turned on, a panel opened).
import { useCallback, useRef, useState } from "react";
import { latestExtent, RadarError, type BlockBox, type RadarExtent, type RadarFailure, type RadarPass } from "./radar-catalog";

export type RadarState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "ready"; passes: RadarPass[]; extent: RadarExtent }
  | { phase: "error"; reason: RadarFailure; detail: string };

export function useRadar(box: BlockBox): { state: RadarState; load: () => void } {
  const [state, setState] = useState<RadarState>({ phase: "idle" });
  const started = useRef(false);
  const load = useCallback(() => {
    if (started.current) return;
    started.current = true;
    setState({ phase: "loading" });
    latestExtent(box)
      .then(({ passes, extent }) => setState({ phase: "ready", passes, extent }))
      .catch((error: unknown) => {
        const failure = error instanceof RadarError ? error : new RadarError("read", (error as Error).message);
        setState({ phase: "error", reason: failure.reason, detail: failure.message });
      });
  }, [box]);
  return { state, load };
}