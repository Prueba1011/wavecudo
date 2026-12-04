"use client";
// The 3D map page: header extras, the night map in its frame, the timeline and the side panel.
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { percentile95 } from "@/model/mosquito";
import { WARNING_SHARE } from "@/model/replay2023";
import { useT } from "../i18n/provider";
import { engineChoiceFrom } from "./engines";
import { LayersPanel } from "./LayersPanel";
import { nowSeries, series2023, type DaySeries } from "./series";
import type { Mode } from "./simulation";
import { SidePanel } from "./SidePanel";
import { Timeline } from "./Timeline";
import { DEFAULT_LAYERS, type LayerId, type LayerState } from "./types";
import { useSimulation } from "./use-simulation";
import { RadarPanel } from "./RadarPanel";
import { useRadar } from "../lib/use-radar";
import Link from "next/link";
import { useAreas } from "../data/use-summary";
import { chosenArea, rememberArea } from "../lib/storage";

const EMPTY_BOX = { north: 0, south: 0, west: 0, east: 0, columns: 1, rows: 1, cellMeters: [1, 1] as [number, number] };
const SceneView = dynamic(() => import("./SceneView"), { ssr: false });

export function Map3DPage({ search }: { search: Record<string, string> }) {
  const { t, lang } = useT();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const choice = engineChoiceFrom(params);
  const test = params.has("test");
  const [mode, setMode] = useState<Mode>("now");
  // the block: ?area=, then the device's choice; any block whose terrain is ready can be shown before the server models it
  const [area] = useState(() => chosenArea());
  const { areas } = useAreas();
  const ready = areas.filter((a) => a.terrainReady);
  const sim = useSimulation({ area, choice, test, mode });
  const { inputs, now, replay, state } = sim;
  const [layers, setLayers] = useState<LayerState>(DEFAULT_LAYERS);
  const [dayIndex, setDayIndex] = useState<number | null>(null);
  const [reset, setReset] = useState(0);
  const [phone, setPhone] = useState(false);
  const [flash, setFlash] = useState(false);
  const [sceneFailed, setSceneFailed] = useState<string | null>(null);
  const lastGeneration = useRef(0);
  const radar = useRadar(inputs?.terrain ?? EMPTY_BOX);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 820px)");
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const series: DaySeries | null = useMemo(() => {
    if (mode === "now" && now && inputs) {
      return nowSeries({
        terrain: inputs.terrain,
        season: now.corrected,
        mosquito: now.mosquito,
        rainMm: inputs.weatherNow.rainMm,
        river: now.river,
        summary: now.summary,
        reports: inputs.reports,
        today: now.summary.today,
        validation: inputs.validationNow,
        todayIndex: now.todayIndex,
      });
    }
    if (mode === "2023" && replay && inputs) {
      return series2023({
        terrain: inputs.terrain,
        season: replay.season,
        mosquito: replay.mosquito,
        rainMm: inputs.weather2023.rainMm,
        river: replay.river,
        validation: inputs.validation2023,
        warningDate: replay.replay.warningDate,
      });
    }
    return null;
  }, [mode, now, replay, inputs]);

  // open the day of ?day=, else the stop day; again whenever the series changes mode
  const seriesKey = series ? `${mode}:${series.dates[0]}:${series.dates.length}` : "";
  useEffect(() => {
    if (!series) return;
    const asked = params.get("day");
    const at = asked ? series.dates.indexOf(asked) : -1;
    setDayIndex(at >= 0 ? at : series.stopIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesKey]);

  useEffect(() => {
    if (sim.generation > lastGeneration.current) {
      lastGeneration.current = sim.generation;
      setFlash(true);
      const timer = setTimeout(() => setFlash(false), 1800);
      return () => clearTimeout(timer);
    }
  }, [sim.generation]);

  const secondWaveFrom = useMemo(() => {
    if (!series) return Infinity;
    const i = series.mosquitoShare.findIndex((v) => v >= WARNING_SHARE);
    return i < 0 ? Infinity : i;
  }, [series]);

  const toggle = useCallback((id: LayerId) => setLayers((l) => ({ ...l, [id]: !l[id] })), []);
  const onDay = useCallback((i: number) => setDayIndex(i), []);

  const blockName = inputs?.summary?.area.name[lang] ?? inputs?.areaName[lang] ?? t("map3d.block.default");
  const day = series && dayIndex !== null ? Math.min(dayIndex, series.dates.length - 1) : 0;
  const analysis = mode === "now" ? now : replay;
  const secondWave = day >= secondWaveFrom;
  const p95 = useMemo(() => {
    if (!series) return 1;
    if (mode === "now" && now) return now.p95;
    if (mode === "2023" && replay) return percentile95(replay.mosquito.risk7, series.from, series.from + series.dates.length - 1);
    return 1;
  }, [mode, now, replay, series]);

  return (
    <div className="m3d" data-testid="map3d-page" data-mode={mode} data-engine={sim.engine?.engine.kind ?? ""} data-state={state.phase} data-layers={[...Object.entries(layers).filter(([, on]) => on).map(([id]) => id), ...(mode === "now" ? ["pins"] : [])].join(",")}>
      <div className="m3d-bar">
        <h1 className="m3d-title">{t("map3d.title")}</h1>
        <div className="m3d-modes" role="group" aria-label={t("map3d.mode")}>
          <button type="button" className={`btn${mode === "now" ? "" : " secondary"}`} aria-pressed={mode === "now"} onClick={() => setMode("now")} data-testid="mode-now">{t("map3d.mode.now")}</button>
          <button type="button" className={`btn${mode === "2023" ? "" : " secondary"}`} aria-pressed={mode === "2023"} onClick={() => setMode("2023")} data-testid="mode-2023">{t("map3d.mode.2023")}</button>
        </div>
        {ready.length >= 2 ? (
          <label className="small mono" data-testid="block-name">
            {t("map3d.block", { name: "" })}
            <select
              value={area}
              onChange={(e) => {
                rememberArea(e.target.value);
                window.location.assign(`/map3d?area=${encodeURIComponent(e.target.value)}`);
              }}
              data-testid="block-select"
            >
              {ready.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name[lang]}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="small mono" data-testid="block-name">{t("map3d.block", { name: blockName })}</p>
        )}
        <Link className="small mono" href="/?another=1" data-testid="see-another">{t("map3d.another")}</Link>
        {inputs && !inputs.summary ? <p className="small mono" data-testid="not-modeled">{t("map3d.notModeled")}</p> : null}
        <p className="small mono" data-testid="engine-label">{sim.engine ? (sim.engine.engine.kind === "gpu" ? t("map3d.engine.gpu") : t("map3d.engine.cpu")) : ""}</p>
      </div>

      {state.phase === "loading-inputs" ? (
        <div className="loading" role="status"><p>{t("common.loading")}</p>{state.slow ? <p>{t("common.slow")}</p> : null}</div>
      ) : null}
      {state.phase === "running" ? (
        <div className="loading" role="status" data-testid="computing">
          <p>{state.engine === "cpu" ? t("map3d.computing.cpu", { pct: Math.round(state.fraction * 100) }) : t("map3d.computing.gpu", { pct: Math.round(state.fraction * 100) })}</p>
        </div>
      ) : null}
      {state.phase === "error" ? (
        <div className="notice" role="alert" data-testid="sim-error">
          <p>{t("map3d.error")}</p>
          <p className="small muted">{state.message}</p>
          <button type="button" className="btn secondary" onClick={sim.reload}>{t("common.retry")}</button>
        </div>
      ) : null}

      {series && inputs && analysis ? (
        <div className="m3d-grid">
          <div className="m3d-main">
            <figure className="m3d-frame" data-testid="map-frame">
              <div className="m3d-canvas">
                <SceneView
                  inputs={inputs}
                  mode={mode}
                  season={mode === "now" ? now!.corrected : replay!.season}
                  mosquito={mode === "now" ? now!.mosquito : replay!.mosquito}
                  series={series}
                  dayIndex={day}
                  secondWave={secondWave}
                  layers={layers}
                  p95={p95}
                  showPins={mode === "now"}
                  radar={layers.radar && radar.state.phase === "ready" ? { width: radar.state.extent.width, height: radar.state.extent.height, data: radar.state.extent.data } : null}
                  resetView={reset}
                  onFail={setSceneFailed}
                />
                <LayersPanel layers={layers} onToggle={toggle} mode={mode} phone={phone} />
                <div className="m3d-controls">
                  <button type="button" className="btn secondary m3d-reset" onClick={() => setReset((n) => n + 1)} data-testid="starting-view">{t("map3d.start")}</button>
                  {!phone ? <p className="m3d-help small">{t("map3d.help")}</p> : null}
                </div>
                {sceneFailed ? <p className="m3d-note" role="status" data-testid="scene-note">{t("map3d.scene.failed")}</p> : null}
              </div>
              <figcaption className="small">{t("map3d.caption")} · {t("map3d.attribution")}</figcaption>
            </figure>
            <Timeline series={series} mode={mode} dayIndex={day} onDay={onDay} secondWave={secondWave} />
          </div>
          <SidePanel
            mode={mode}
            inputs={inputs}
            now={now}
            replay={replay}
            series={series}
            dayIndex={day}
            engineKind={sim.engine?.engine.kind ?? "cpu"}
            cpuReason={sim.engine?.cpuReason ?? null}
            runMs={sim.runMs}
            comparison={sim.comparison}
            test={test}
            flash={flash}
            generation={sim.generation}
            radar={<RadarPanel state={radar.state} load={radar.load} layerOn={layers.radar} />}
          />
        </div>
      ) : null}
    </div>
  );
}
