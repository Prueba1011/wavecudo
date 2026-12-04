"use client";
// The three.js scene on the page: creates the scene once, and feeds it the day, the layers and the pins.
import { useEffect, useMemo, useRef } from "react";
import { PUDDLE_M } from "@/model/water";
import { smoothTerrain } from "@/model/terrain";
import { SceneGeo } from "./scene-geo";
import { MapScene } from "./scene";
import { buildStreets } from "./streets-texture";
import type { SceneProps } from "./types";

export default function SceneView(props: SceneProps) {
  const { inputs, mode, season, mosquito, series, dayIndex, secondWave, layers, p95, showPins, resetView, radar, onReady, onFail } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MapScene | null>(null);
  const latest = useRef(props);
  latest.current = props;

  const geo = useMemo(() => new SceneGeo(inputs.terrain, smoothTerrain(inputs.terrain)), [inputs.terrain]);
  // cells the model wets on some day of the timeline: the press places and the blind basins turn green there
  const wet = useMemo(() => {
    const cells = geo.columns * geo.rows;
    const flags = new Uint8Array(cells);
    for (let d = series.from; d < series.from + series.dates.length; d++) {
      const depth = season.endDepth[d];
      for (let q = 0; q < cells; q++) if (depth[q] >= PUDDLE_M) flags[q] = 1;
    }
    return flags;
  }, [geo, season, series]);

  // the scene is created once per terrain and mode
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let scene: MapScene | null = null;
    (async () => {
      try {
        const streets = await buildStreets(inputs.terrain);
        if (cancelled) return;
        const isWet = (lat: number, lon: number) => {
          const q = geo.cellOf(lat, lon);
          return q >= 0 && wet[q] === 1;
        };
        const press = (mode === "now" ? inputs.validationNow.flood.places : inputs.validation2023.flood.places).map((p) => ({ lat: p.lat, lon: p.lon, wet: isWet(p.lat, p.lon) }));
        scene = new MapScene({
          container: host,
          geo,
          river: season.river,
          streets: streets.canvas,
          pumps: mode === "now" ? inputs.pumps : [],
          places: inputs.places.map((p) => ({ lat: p.lat, lon: p.lon, market: p.kind === "market" })),
          press,
          basins: inputs.basins.map((b) => ({ lat: b.lat, lon: b.lon, wet: isWet(b.lat, b.lon) })),
          unosat: inputs.unosat,
          districts: inputs.districts,
          reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        });
        sceneRef.current = scene;
        host.setAttribute("data-streets", `${streets.loaded}/${streets.asked}`);
        apply(scene, latest.current, host);
        onReady?.();
      } catch (error) {
        onFail?.((error as Error).message);
      }
    })();
    return () => {
      cancelled = true;
      scene?.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, mode, inputs.terrain]);

  // what changes with the day, the layers, the reports, the radar and the camera button
  useEffect(() => {
    const scene = sceneRef.current;
    if (scene && hostRef.current) apply(scene, props, hostRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayIndex, secondWave, layers, showPins, inputs.reports, season, mosquito, p95, radar]);

  useEffect(() => {
    sceneRef.current?.resetView();
  }, [resetView]);

  return <div ref={hostRef} data-testid="scene" style={{ width: "100%", height: "100%" }} />;
}

function apply(scene: MapScene, props: SceneProps, host: HTMLElement): void {
  const { season, mosquito, series, dayIndex, secondWave, layers, p95, showPins, inputs, radar } = props;
  const d = series.from + dayIndex;
  const risk = mosquito.risk7[d];
  const values = new Float32Array(risk.length);
  if (p95 > 0) for (let q = 0; q < risk.length; q++) values[q] = risk[q] / p95;
  scene.setDay(season.endDepth[d], values, secondWave);
  scene.setLayers(layers, showPins);
  scene.setPins(showPins ? inputs.reports : []);
  scene.setRadar(radar ?? null);
  host.setAttribute("data-water-cells", String(scene.stats.waterCells));
  host.setAttribute("data-hatch-cells", String(scene.stats.hatchCells));
  host.setAttribute("data-particles", String(scene.stats.particles));
  host.setAttribute("data-second-wave", secondWave ? "yes" : "no");
  host.setAttribute("data-layers", scene.visibleLayers().join(","));
  host.setAttribute("data-day", series.dates[dayIndex]);
}
