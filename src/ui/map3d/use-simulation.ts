"use client";
// The controller of the 3D page: loads the inputs, runs the season on an engine, and runs it again when the reports change.
import { useCallback, useEffect, useRef, useState } from "react";
import type { WaterEngineApi } from "@/gpu/engine";
import { chooseEngine, createCpuEngine, type ChosenEngine, type EngineChoice } from "./engines";
import { loadMapInputs, loadReports, type MapInputs } from "./inputs";
import { analyze2023, analyzeNow, run2023Water, runNowWater, type Analysis2023, type Mode, type NowAnalysis, type NowWater } from "./simulation";
import { compareEngines, type Comparison } from "./compare";

export type SimState =
  | { phase: "loading-inputs"; slow: boolean }
  | { phase: "running"; fraction: number; engine: ChosenEngine["engine"]["kind"] | null }
  | { phase: "error"; message: string }
  | { phase: "ready" };

export interface Simulation {
  state: SimState;
  inputs: MapInputs | null;
  now: NowAnalysis | null;
  nowWater: NowWater | null;
  replay: Analysis2023 | null;
  engine: ChosenEngine | null;
  /** Run time of the Now season (both runs) in milliseconds. */
  runMs: number | null;
  comparison: Comparison | null;
  /** Counts up each time a new simulation of the season finishes after the first. */
  generation: number;
  reload: () => void;
}

interface Options {
  /** The block to show: the main one, or any block whose terrain is ready. */
  area: string;
  choice: EngineChoice;
  test: boolean;
  mode: Mode;
}

export function useSimulation({ area, choice, test, mode }: Options): Simulation {
  const [state, setState] = useState<SimState>({ phase: "loading-inputs", slow: false });
  const [inputs, setInputs] = useState<MapInputs | null>(null);
  const [now, setNow] = useState<NowAnalysis | null>(null);
  const [nowWater, setNowWater] = useState<NowWater | null>(null);
  const [replay, setReplay] = useState<Analysis2023 | null>(null);
  const [engine, setEngine] = useState<ChosenEngine | null>(null);
  const [runMs, setRunMs] = useState<number | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [generation, setGeneration] = useState(0);
  const [tick, setTick] = useState(0);
  const engineRef = useRef<ChosenEngine | null>(null);
  const cpuRef = useRef<WaterEngineApi | null>(null);
  const reportsKey = useRef<string>("");

  // 1. inputs and the first Now simulation
  useEffect(() => {
    let cancelled = false;
    const slow = setTimeout(() => setState((s) => (s.phase === "loading-inputs" ? { phase: "loading-inputs", slow: true } : s)), 8000);
    (async () => {
      try {
        setState({ phase: "loading-inputs", slow: false });
        const loaded = await loadMapInputs(area);
        if (cancelled) return;
        setInputs(loaded);
        reportsKey.current = reportsSignature(loaded.reports);
        const chosen = engineRef.current ?? (await chooseEngine(choice));
        engineRef.current = chosen;
        if (cancelled) return;
        setEngine(chosen);
        setState({ phase: "running", fraction: 0, engine: chosen.engine.kind });
        const started = performance.now();
        const water = await runNowWater(chosen.engine, loaded, (f) => !cancelled && setState({ phase: "running", fraction: f, engine: chosen.engine.kind }));
        if (cancelled) return;
        setNowWater(water);
        setNow(analyzeNow(loaded, water));
        setRunMs(performance.now() - started);
        setReplay(null);
        replayStarted.current = false;
        if (test) {
          const cpu = (cpuRef.current ??= await createCpuEngine());
          const cpuWater = await runNowWater(cpu, loaded);
          if (cancelled) return;
          setComparison(compareEngines({ water, analysis: analyzeNow(loaded, water) }, { water: cpuWater, analysis: analyzeNow(loaded, cpuWater) }));
        }
        setState({ phase: "ready" });
      } catch (error) {
        if (!cancelled) setState({ phase: "error", message: (error as Error).message });
      } finally {
        clearTimeout(slow);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(slow);
    };
  }, [choice, test, tick]);

  // 2. the 2023 replay, the first time the mode is asked for (once the first Now simulation is done)
  const replayStarted = useRef(false);
  useEffect(() => {
    if (mode !== "2023" || !inputs || !now || !engineRef.current || replayStarted.current) return;
    replayStarted.current = true;
    const chosen = engineRef.current;
    (async () => {
      try {
        setState({ phase: "running", fraction: 0, engine: chosen.engine.kind });
        const season = await run2023Water(chosen.engine, inputs, (f) => setState({ phase: "running", fraction: f, engine: chosen.engine.kind }));
        setReplay(analyze2023(inputs, season));
        setState({ phase: "ready" });
      } catch (error) {
        replayStarted.current = false;
        setState({ phase: "error", message: (error as Error).message });
      }
    })();
  }, [mode, inputs, now]);
  // 3. new reports: poll every 15 s and when another tab announces one; simulate the season again when they changed
  const check = useCallback(async () => {
    if (!inputs || state.phase !== "ready") return;
    try {
      const reports = await loadReports();
      const signature = reportsSignature(reports);
      if (signature === reportsKey.current) return;
      reportsKey.current = signature;
      const next = { ...inputs, reports };
      const chosen = engineRef.current;
      if (!chosen) return;
      setState({ phase: "running", fraction: 0, engine: chosen.engine.kind });
      const started = performance.now();
      const water = await runNowWater(chosen.engine, next, (f) => setState({ phase: "running", fraction: f, engine: chosen.engine.kind }));
      setInputs(next);
      setNowWater(water);
      setNow(analyzeNow(next, water));
      setRunMs(performance.now() - started);
      setGeneration((g) => g + 1);
      setState({ phase: "ready" });
    } catch {
      // the next poll tries again
    }
  }, [inputs, state.phase]);
  useEffect(() => {
    const timer = setInterval(() => void check(), 15_000);
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel("wavecudo");
      channel.onmessage = () => void check();
    } catch {
      // no BroadcastChannel: only the poll runs
    }
    return () => {
      clearInterval(timer);
      channel?.close();
    };
  }, [check]);

  useEffect(
    () => () => {
      engineRef.current?.engine.dispose();
      cpuRef.current?.dispose();
    },
    [],
  );

  const reload = useCallback(() => {
    setReplay(null);
    setTick((n) => n + 1);
  }, []);
  return { state, inputs, now, nowWater, replay, engine, runMs, comparison, generation, reload };
}

function reportsSignature(reports: { id: string; type: string; date: string }[]): string {
  return `${reports.length}:${reports.map((r) => r.id).sort().join(",")}`;
}
