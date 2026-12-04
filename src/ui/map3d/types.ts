// Shared types of the 3D page.
import type { MapInputs } from "./inputs";
import type { Mode } from "./simulation";
import type { DaySeries } from "./series";
import type { MosquitoSeason } from "@/model/mosquito";
import type { SeasonResult } from "@/model/types";

export type LayerId = "streets" | "zones" | "pumps" | "flooding" | "radar" | "dengue" | "places";

export type LayerState = Record<LayerId, boolean>;

/** On by default: streets, zones, pumps. */
export const DEFAULT_LAYERS: LayerState = {
  streets: true,
  zones: true,
  pumps: true,
  flooding: false,
  radar: false,
  dengue: false,
  places: false,
};

/** Colors of the night map. The legend and the map read the same constants. */
export const NIGHT = {
  background: "#05080c",
  panel: "rgba(5,8,12,.8)",
  line: "#2a3a4c",
  text: "#dce6f0",
  water: "#36d1ff",
  waterShallow: "#1f9eff",
  waterDeep: "#52ebff",
  mosquito: "#ff3d8d",
  press: "#ffb347",
  pump: "#50e68c",
  dengueBorder: "#c2362b",
  basinWet: "#50e68c",
} as const;

/** What the scene draws for the selected day. */
export interface SceneProps {
  inputs: MapInputs;
  mode: Mode;
  season: SeasonResult;
  mosquito: MosquitoSeason;
  series: DaySeries;
  /** Index into the timeline. */
  dayIndex: number;
  secondWave: boolean;
  layers: LayerState;
  /** Mosquito value per cell for the day, 0 to 1 and more (the 7-day risk over its 95th percentile). */
  p95: number;
  /** Pins show in Now mode only. */
  showPins: boolean;
  /** Called once the first frame is drawn, and with the failure when the scene cannot start. */
  onReady?: () => void;
  onFail?: (message: string) => void;
  /** The flood extent read from the satellite radar (1 where water), or null. */
  radar?: { width: number; height: number; data: Uint8Array } | null;
  /** The camera goes back to its starting view when this number changes. */
  resetView: number;
}
