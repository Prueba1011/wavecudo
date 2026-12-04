"use client";
// The Home map: the 64 zones, the water and mosquito layers of the chosen week (or of the alert), a tap on a zone opens its card.
import { useEffect, useRef } from "react";
import type * as LeafletNS from "leaflet";
import type { Summary } from "@/model/types";
import { useT } from "../i18n/provider";
import { layerImage } from "../lib/cell-image";
import { addBlockOutlines, addCellImage, addZones, blockBounds, createMap, zoneBounds, type OutlinedBlock, type ZonesLayer } from "./leaflet-map";
import { useLeafletMap } from "./use-leaflet-map";

export type Step = number | "alert";

export function HomeMap({
  summary,
  step,
  selectedId,
  focus,
  onSelect,
  onOutside,
  outlines = [],
  onBlockTap,
  zoomOut = 0,
}: {
  summary: Summary;
  step: Step;
  selectedId: string | null;
  /** Asks the map to move to a zone; a new `tick` moves it again. */
  focus: { id: string; tick: number } | null;
  onSelect: (id: string) => void;
  onOutside: (lat: number, lon: number) => void;
  /** Other blocks of the city, drawn dashed with their status. */
  outlines?: OutlinedBlock[];
  onBlockTap?: (id: string) => void;
  /** A new value zooms the map out to show the city around the block. */
  zoomOut?: number;
}) {
  const { t } = useT();
  const labels = useRef({ modeled: t("map.modeled"), back: t("map.back") });
  labels.current = { modeled: t("map.modeled"), back: t("map.back") };
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onOutsideRef = useRef(onOutside);
  onOutsideRef.current = onOutside;

  const { ref, api } = useLeafletMap(summary.area.id, (L, element) => {
    const bounds = blockBounds(L, summary);
    const made = createMap(L, element, {
      bounds,
      backLabel: labels.current.back,
      modeledLabel: labels.current.modeled,
      summary,
      hideLabelsBelowZoom: true,
    });
    made.map.on("click", (e: LeafletNS.LeafletMouseEvent) => {
      if (!bounds.contains(e.latlng)) onOutsideRef.current(e.latlng.lat, e.latlng.lng);
    });
    return made;
  });

  // water and mosquito images of the step
  const overlays = useRef<LeafletNS.ImageOverlay[]>([]);
  useEffect(() => {
    if (!api) return;
    for (const o of overlays.current) o.remove();
    overlays.current = [];
    const { columns, rows } = summary.grid;
    const layers =
      step === "alert"
        ? { key: "today", water: summary.layers.today.water, mosquito: summary.layers.today.mosquito, compressed: false }
        : { key: summary.layers.weeks[step].start, water: summary.layers.weeks[step].water, mosquito: summary.layers.weeks[step].mosquito, compressed: true };
    const water = layerImage(layers.key, "water", layers.water, layers.compressed, columns, rows);
    const mosquito = layerImage(layers.key, "mosquito", layers.mosquito, layers.compressed, columns, rows);
    overlays.current = [addCellImage(api, summary, water), addCellImage(api, summary, mosquito)];
  }, [api, summary, step]);

  // zones: thin lines, small labels; alert zones show their name in solid ink (many mosquitoes) or boxed (quite a few)
  const zonesLayer = useRef<ZonesLayer | null>(null);
  useEffect(() => {
    if (!api) return;
    zonesLayer.current?.dispose();
    zonesLayer.current = addZones(api, summary, {
      style: (z) => (z.id === selectedId ? { weight: 3, color: "#1d1a16" } : { weight: 1, color: "#6b6252" }),
      labelClass: (z) => (step === "alert" ? (z.alert.level === "high" ? "solid" : z.alert.level === "medium" ? "boxed" : "") : ""),
      labelText: (z) => z.id,
      onClick: (z) => onSelectRef.current(z.id),
    });
    return () => zonesLayer.current?.dispose();
  }, [api, summary, step, selectedId]);

  const onBlockTapRef = useRef(onBlockTap);
  onBlockTapRef.current = onBlockTap;
  useEffect(() => {
    if (!api || outlines.length === 0) return;
    const layer = addBlockOutlines(api, outlines, (id) => onBlockTapRef.current?.(id));
    return () => layer.dispose();
  }, [api, outlines]);

  useEffect(() => {
    if (!api || zoomOut === 0) return;
    api.map.setView(api.startingBounds.getCenter(), 12);
  }, [api, zoomOut]);

  useEffect(() => {
    if (!api || !focus) return;
    const zone = summary.zones.find((z) => z.id === focus.id);
    if (zone) api.map.fitBounds(zoneBounds(api.L, zone), { maxZoom: 16, padding: [20, 20] });
  }, [api, summary, focus]);

  return <div ref={ref} className="map" role="region" aria-label={t("map.aria")} data-testid="home-map" data-ready={api ? "yes" : "no"} />;
}
