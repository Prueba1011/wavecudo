// Leaflet 1.9.4 helpers shared by every map (BRIEF.md section 7). Runs in the browser only.
import type * as LeafletNS from "leaflet";
import type { Summary, ZoneSummary } from "@/model/types";

export type Leaflet = typeof LeafletNS;

export interface MapApi {
  L: Leaflet;
  map: LeafletNS.Map;
  /** Fits the modeled block (or the bounds the map started with). */
  startingBounds: LeafletNS.LatLngBounds;
}

export const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const OSM_ATTRIBUTION = "© OpenStreetMap contributors";
/** Zone labels hide below this zoom on the Home, Team and news maps. */
export const LABEL_MIN_ZOOM = 13.25;

export async function loadLeaflet(): Promise<Leaflet> {
  const mod = (await import("leaflet")) as unknown as { default?: Leaflet } & Leaflet;
  return mod.default ?? mod;
}

export function blockBounds(L: Leaflet, summary: Summary): LeafletNS.LatLngBounds {
  const a = summary.area;
  return L.latLngBounds([a.south, a.west], [a.north, a.east]);
}

export interface CreateOptions {
  bounds: LeafletNS.LatLngBounds;
  /** Text of the "back to the starting view" button; null leaves the button out. */
  backLabel: string | null;
  /** Label of the modeled area; null leaves it out (and the darkening). */
  modeledLabel: string | null;
  summary: Summary;
  hideLabelsBelowZoom?: boolean;
  padding?: [number, number];
}

/** Map with cool-gray OSM tiles, + and - buttons, wheel zoom only after a click, and the modeled block marked. */
export function createMap(L: Leaflet, element: HTMLElement, options: CreateOptions): MapApi {
  const map = L.map(element, {
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    scrollWheelZoom: false,
    attributionControl: true,
    minZoom: 10,
    maxZoom: 19,
  });
  L.tileLayer(OSM_TILES, { attribution: OSM_ATTRIBUTION, maxZoom: 19, crossOrigin: true }).addTo(map);
  map.fitBounds(options.bounds, { padding: options.padding ?? [8, 8] });

  // the mouse wheel zooms only after a click on the map, and stops again when the pointer leaves it
  map.on("click", () => map.scrollWheelZoom.enable());
  element.addEventListener("mouseleave", () => map.scrollWheelZoom.disable());

  if (options.modeledLabel) {
    const a = options.summary.area;
    const block: LeafletNS.LatLngTuple[] = [
      [a.north, a.west],
      [a.north, a.east],
      [a.south, a.east],
      [a.south, a.west],
    ];
    const world: LeafletNS.LatLngTuple[] = [
      [-4.0, -82.0],
      [-4.0, -79.0],
      [-6.5, -79.0],
      [-6.5, -82.0],
    ];
    L.polygon([world, block], { stroke: false, fillColor: "#1d1a16", fillOpacity: 0.45, interactive: false }).addTo(map);
    L.rectangle([[a.south, a.west], [a.north, a.east]], { color: "#1d1a16", weight: 3, fill: false, interactive: false }).addTo(map);
    L.marker([a.south, (a.west + a.east) / 2], {
      interactive: false,
      icon: L.divIcon({ className: "", html: `<span class="modeled-label">${options.modeledLabel}</span>`, iconAnchor: [90, 20] }),
    }).addTo(map);
  }

  if (options.backLabel) {
    const label = options.backLabel;
    const Back = L.Control.extend({
      onAdd() {
        const button = L.DomUtil.create("button", "map-control") as HTMLButtonElement;
        button.type = "button";
        button.textContent = "⌖";
        button.title = label;
        button.setAttribute("aria-label", label);
        L.DomEvent.disableClickPropagation(button);
        button.addEventListener("click", () => map.fitBounds(options.bounds, { padding: options.padding ?? [8, 8] }));
        return button;
      },
    });
    new Back({ position: "topleft" }).addTo(map);
  }

  if (options.hideLabelsBelowZoom) {
    const toggle = (): void => {
      element.classList.toggle("labels-hidden", map.getZoom() < LABEL_MIN_ZOOM);
    };
    map.on("zoomend", toggle);
    toggle();
  }
  return { L, map, startingBounds: options.bounds };
}

export function zoneBounds(L: Leaflet, zone: ZoneSummary): LeafletNS.LatLngBounds {
  return L.latLngBounds([zone.bounds.south, zone.bounds.west], [zone.bounds.north, zone.bounds.east]);
}

export interface ZoneStyle {
  weight: number;
  color: string;
  fillColor?: string;
  fillOpacity?: number;
}

export interface ZonesLayer {
  group: LeafletNS.LayerGroup;
  rectangles: Map<string, LeafletNS.Rectangle>;
  labels: Map<string, LeafletNS.Marker>;
  dispose: () => void;
}

/** Zones with thin lines and small monospace labels at their northwest corner. */
export function addZones(
  api: MapApi,
  summary: Summary,
  options: {
    style: (zone: ZoneSummary) => ZoneStyle;
    labelClass: (zone: ZoneSummary) => string;
    labelText: (zone: ZoneSummary) => string;
    onClick?: (zone: ZoneSummary) => void;
    label?: (zone: ZoneSummary) => string;
  },
): ZonesLayer {
  const { L, map } = api;
  const group = L.layerGroup().addTo(map);
  const rectangles = new Map<string, LeafletNS.Rectangle>();
  const labels = new Map<string, LeafletNS.Marker>();
  for (const zone of summary.zones) {
    // zones are not clickable themselves: a tap on the map is matched with the zone that holds it (below), which also works under the layers
    const rect = L.rectangle(zoneBounds(L, zone), { ...options.style(zone), fillOpacity: options.style(zone).fillOpacity ?? 0, interactive: false });
    rect.addTo(group);
    rectangles.set(zone.id, rect);
    const label = L.marker([zone.bounds.north, zone.bounds.west], {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: "",
        html: `<span class="zone-label ${options.labelClass(zone)}">${options.labelText(zone)}</span>`,
        iconAnchor: [-2, -2],
      }),
    }).addTo(group);
    labels.set(zone.id, label);
  }
  const tap = (e: LeafletNS.LeafletMouseEvent): void => {
    const hit = summary.zones.find(
      (z) => e.latlng.lat <= z.bounds.north && e.latlng.lat >= z.bounds.south && e.latlng.lng >= z.bounds.west && e.latlng.lng <= z.bounds.east,
    );
    if (hit) options.onClick?.(hit);
  };
  if (options.onClick) map.on("click", tap);
  return {
    group,
    rectangles,
    labels,
    dispose: () => {
      map.off("click", tap);
      group.remove();
    },
  };
}

/** Image of a cell layer over the block. Multiplied over the map so streets stay readable, like ink on paper. */
export function addCellImage(api: MapApi, summary: Summary, url: string): LeafletNS.ImageOverlay {
  const a = summary.area;
  return api.L.imageOverlay(url, [[a.south, a.west], [a.north, a.east]], { className: "cell-overlay", interactive: false, opacity: 0.85 }).addTo(api.map);
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export function pinIcon(L: Leaflet, className: string, label = ""): LeafletNS.DivIcon {
  return L.divIcon({ className: "", html: `<div class="pin ${className}">${label}</div>`, iconSize: [16, 16], iconAnchor: [8, 8] });
}
export interface OutlinedBlock {
  id: string;
  bounds: { north: number; south: number; west: number; east: number };
  /** Text shown inside the outline ("modeled · tap it", "requested"…). */
  label: string;
  /** "candidate" is the block a tap outside marked, waiting for "Ask for this area". */
  kind: "modeled" | "requested" | "failed" | "candidate";
}

/** Other blocks of the city as dashed outlines with their status. A tap on a modeled one calls `onTap`. */
export function addBlockOutlines(api: MapApi, blocks: OutlinedBlock[], onTap: (id: string) => void): { dispose: () => void } {
  const { L, map } = api;
  const layers: LeafletNS.Layer[] = [];
  for (const b of blocks) {
    const color = b.kind === "failed" ? "#b0306a" : b.kind === "candidate" ? "#1f5fa8" : "#1d1a16";
    const rect = L.rectangle(
      [
        [b.bounds.south, b.bounds.west],
        [b.bounds.north, b.bounds.east],
      ],
      { color, weight: 2, dashArray: "6 6", fill: b.kind === "candidate", fillOpacity: 0.08, interactive: b.kind === "modeled" },
    ).addTo(map);
    if (b.kind === "modeled") rect.on("click", () => onTap(b.id));
    const label = L.marker([(b.bounds.north + b.bounds.south) / 2, (b.bounds.west + b.bounds.east) / 2], {
      interactive: b.kind === "modeled",
      icon: L.divIcon({ className: "", html: `<span class="block-label ${b.kind}">${escapeHtml(b.label)}</span>`, iconAnchor: [60, 10] }),
    }).addTo(map);
    if (b.kind === "modeled") label.on("click", () => onTap(b.id));
    layers.push(rect, label);
  }
  return { dispose: () => layers.forEach((l) => l.remove()) };
}
