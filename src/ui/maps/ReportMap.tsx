"use client";
// The report map: a tap places a draggable pin. The block is darkened outside. Reports anywhere in Piura are accepted.
import { useEffect, useRef } from "react";
import type * as LeafletNS from "leaflet";
import type { Summary } from "@/model/types";
import { PIURA_BOX } from "@/model/geo";
import { useT } from "../i18n/provider";
import { addZones, blockBounds, createMap, pinIcon, zoneBounds } from "./leaflet-map";
import { useLeafletMap } from "./use-leaflet-map";

export type MapCommand = { kind: "city" | "zone" | "point"; tick: number } | null;

export function ReportMap({
  summary,
  point,
  zoneId,
  command,
  onPoint,
}: {
  summary: Summary;
  point: { lat: number; lon: number } | null;
  zoneId: string | null;
  command: MapCommand;
  onPoint: (lat: number, lon: number) => void;
}) {
  const { t } = useT();
  const labels = useRef({ modeled: t("map.modeled"), back: t("map.back") });
  labels.current = { modeled: t("map.modeled"), back: t("map.back") };
  const onPointRef = useRef(onPoint);
  onPointRef.current = onPoint;

  const { ref, api } = useLeafletMap(`${summary.area.id}:${zoneId ?? ""}`, (L, element) => {
    const zone = zoneId ? summary.zones.find((z) => z.id === zoneId) : undefined;
    const bounds = zone ? zoneBounds(L, zone).pad(0.4) : blockBounds(L, summary);
    const made = createMap(L, element, { bounds, backLabel: labels.current.back, modeledLabel: labels.current.modeled, summary, hideLabelsBelowZoom: true });
    made.map.on("click", (e: LeafletNS.LeafletMouseEvent) => onPointRef.current(e.latlng.lat, e.latlng.lng));
    addZones(made, summary, { style: () => ({ weight: 1, color: "#6b6252" }), labelClass: () => "", labelText: (z) => z.id });
    return made;
  });

  const marker = useRef<LeafletNS.Marker | null>(null);
  useEffect(() => {
    if (!api) return;
    const { L, map } = api;
    if (!point) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      marker.current = L.marker([point.lat, point.lon], { draggable: true, icon: pinIcon(L, "here") }).addTo(map);
      marker.current.on("dragend", () => {
        const p = marker.current?.getLatLng();
        if (p) onPointRef.current(p.lat, p.lng);
      });
      marker.current.getElement()?.setAttribute("data-testid", "report-pin");
    } else {
      marker.current.setLatLng([point.lat, point.lon]);
    }
  }, [api, point]);

  useEffect(() => {
    if (!api || !command) return;
    const { L, map } = api;
    if (command.kind === "city") map.fitBounds(L.latLngBounds([PIURA_BOX.south, PIURA_BOX.west], [PIURA_BOX.north, PIURA_BOX.east]));
    else if (command.kind === "zone") {
      const zone = summary.zones.find((z) => z.id === zoneId);
      if (zone) map.fitBounds(zoneBounds(L, zone).pad(0.4));
    } else if (command.kind === "point" && point) map.setView([point.lat, point.lon], Math.max(map.getZoom(), 16));
  }, [api, command, summary, zoneId, point]);

  return <div ref={ref} className="map tall" role="application" aria-label={t("rmap.aria")} data-testid="report-map" data-ready={api ? "yes" : "no"} />;
}