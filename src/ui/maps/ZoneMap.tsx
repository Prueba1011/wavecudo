"use client";
// The zone map: fits the zone with its neighbors at the edges, the water or mosquito layer of today, and markers that show their text when tapped.
import { useEffect, useRef } from "react";
import type * as LeafletNS from "leaflet";
import type { Summary, ZoneSummary } from "@/model/types";
import { useT } from "../i18n/provider";
import { dateWithYear, formatNumber, shortDate } from "../lib/format";
import { layerImage } from "../lib/cell-image";
import { addCellImage, addZones, createMap, escapeHtml, pinIcon, zoneBounds, type ZonesLayer } from "./leaflet-map";
import { useLeafletMap } from "./use-leaflet-map";

export type ZoneLayerKind = "water" | "mosquito";

function metersBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dy = (lat2 - lat1) * 110_574;
  const dx = (lon2 - lon1) * 111_320 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  return Math.sqrt(dx * dx + dy * dy);
}

export function ZoneMap({ summary, zone, layer }: { summary: Summary; zone: ZoneSummary; layer: ZoneLayerKind }) {
  const { t, lang } = useT();
  const backLabel = useRef(t("map.back"));
  backLabel.current = t("map.back");

  const { ref, api } = useLeafletMap(`${summary.area.id}:${zone.id}`, (L, element) => {
    const bounds = zoneBounds(L, zone).pad(0.35);
    return createMap(L, element, { bounds, backLabel: backLabel.current, modeledLabel: null, summary, padding: [4, 4] });
  });

  const image = useRef<LeafletNS.ImageOverlay | null>(null);
  useEffect(() => {
    if (!api) return;
    image.current?.remove();
    const { columns, rows } = summary.grid;
    const layerString = layer === "water" ? summary.layers.today.water : summary.layers.today.mosquito;
    image.current = addCellImage(api, summary, layerImage("today", layer, layerString, false, columns, rows));
    return () => {
      image.current?.remove();
    };
  }, [api, summary, layer]);

  const zones = useRef<ZonesLayer | null>(null);
  useEffect(() => {
    if (!api) return;
    zones.current?.dispose();
    zones.current = addZones(api, summary, {
      style: (z) => (z.id === zone.id ? { weight: 4, color: "#1d1a16" } : { weight: 1, color: "#6b6252" }),
      labelClass: (z) => (z.id === zone.id ? "chip-ink" : ""),
      labelText: (z) => z.id,
    });
    return () => zones.current?.dispose();
  }, [api, summary, zone]);

  // markers: places with many people, the zone's reports, pumps within about 1 km
  useEffect(() => {
    if (!api) return;
    const { L, map } = api;
    const group = L.layerGroup().addTo(map);
    const add = (lat: number, lon: number, cls: string, label: string, html: string, testId: string): void => {
      const marker = L.marker([lat, lon], { icon: pinIcon(L, cls, label), title: html.replace(/<[^>]+>/g, " ").trim(), keyboard: true });
      marker.bindPopup(html);
      marker.on("add", () => marker.getElement()?.setAttribute("data-testid", testId));
      marker.addTo(group);
    };
    for (const p of zone.exposedPlaces) {
      const cls = p.kind === "health" ? "health" : p.kind === "market" ? "square market" : "square school";
      add(p.lat, p.lon, cls, "", `<strong>${escapeHtml(p.name)}</strong><br>${escapeHtml(t("marker.people", { n: formatNumber(p.people, lang) }))}`, `marker-${p.kind}`);
    }
    for (const r of summary.reports.filter((x) => x.zone === zone.id)) {
      const date = shortDate(r.date, lang);
      if (r.type === "water") {
        const depth = r.depthCm === null ? "?" : r.approxDepth ? `~${r.depthCm}` : String(r.depthCm);
        const note = r.approxDepth ? `<br>${escapeHtml(t("marker.approx"))}` : "";
        add(r.lat, r.lon, "water", "", escapeHtml(t("marker.water.text", { cm: depth, date })) + note, "marker-water");
      } else if (r.type === "containers") {
        add(r.lat, r.lon, "containers", "", escapeHtml(t("marker.containers.text", { n: r.containers.length, date })), "marker-containers");
      } else {
        add(r.lat, r.lon, "dried", "", escapeHtml(t("marker.dried.text", { date })), "marker-dried");
      }
    }
    for (const pump of summary.pumps) {
      if (metersBetween(zone.center.lat, zone.center.lon, pump.lat, pump.lon) > 1000) continue;
      const source = pump.assumed ? t("marker.pump.assumed") : t("marker.pump.measured");
      add(pump.lat, pump.lon, "pump", "B", `<strong>${escapeHtml(t("marker.pump"))}</strong><br>${escapeHtml(t("marker.pump.text", { name: pump.name, flow: pump.flowLps, source }))}`, "marker-pump");
    }
    return () => {
      group.remove();
    };
  }, [api, summary, zone, t, lang]);

  return <div ref={ref} className="map tall" role="region" aria-label={`${t("zone.map")} ${zone.id}`} data-testid="zone-map" data-ready={api ? "yes" : "no"} data-date={dateWithYear(summary.today, lang)} />;
}
