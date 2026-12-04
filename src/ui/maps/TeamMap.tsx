"use client";
// The team map: zones filled by level (fuchsia high, amber medium), "C4 · 1" labels for the listed zones, the route outlined in ink.
import { useEffect, useRef } from "react";
import type { Summary } from "@/model/types";
import { useT } from "../i18n/provider";
import { addZones, blockBounds, createMap, type ZonesLayer } from "./leaflet-map";
import { useLeafletMap } from "./use-leaflet-map";

export function TeamMap({
  summary,
  listed,
  route,
  selectedId,
  onSelect,
}: {
  summary: Summary;
  /** Zones in the visible part of the list. */
  listed: string[];
  route: string[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const { t } = useT();
  const labels = useRef({ modeled: t("map.modeled"), back: t("map.back") });
  labels.current = { modeled: t("map.modeled"), back: t("map.back") };
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const { ref, api } = useLeafletMap(summary.area.id, (L, element) =>
    createMap(L, element, { bounds: blockBounds(L, summary), backLabel: labels.current.back, modeledLabel: labels.current.modeled, summary, hideLabelsBelowZoom: true }),
  );

  const layer = useRef<ZonesLayer | null>(null);
  useEffect(() => {
    if (!api) return;
    layer.current?.dispose();
    layer.current = addZones(api, summary, {
      style: (z) => {
        const inRoute = route.includes(z.id);
        const fill = z.alert.level === "high" ? "#e5277a" : z.alert.level === "medium" ? "#d9770f" : undefined;
        return {
          weight: inRoute ? 5 : z.id === selectedId ? 3 : 1,
          color: inRoute || z.id === selectedId ? "#1d1a16" : "#6b6252",
          fillColor: fill,
          fillOpacity: fill ? 0.4 : 0,
        };
      },
      labelClass: (z) => (route.includes(z.id) ? "solid" : ""),
      labelText: (z) => (listed.includes(z.id) ? `${z.id} · ${z.priority.rank}` : z.id),
      onClick: (z) => onSelectRef.current(z.id),
    });
    return () => layer.current?.dispose();
  }, [api, summary, listed, route, selectedId]);

  return <div ref={ref} className="map tall" role="region" aria-label={t("map.aria")} data-testid="team-map" data-ready={api ? "yes" : "no"} />;
}
