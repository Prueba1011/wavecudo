// What the 3D page reads from the public routes, mapped to English names with the same mappers the server uses.
import {
  mapApiReports,
  mapBasins,
  mapDistricts,
  mapPlaces,
  mapPumps,
  mapTerrain,
  mapValidation2023,
  mapValidationNow,
  mapWeather2023,
  mapWeatherBackup,
  type RawApiReport,
  type RawBasinFile,
  type RawDistrictFile,
  type RawPlaceFile,
  type RawPumpFile,
  type RawTerrain,
  type RawValidation2023,
  type RawValidationNow,
  type RawWeatherFile,
} from "@/model/asset-mappers";
import type { Basin, District, Place, Pump, Report, Summary, TerrainGrid, Validation2023, ValidationNow, Weather } from "@/model/types";
import { fetchJson } from "../lib/fetch";

/** A GeoJSON file as the page draws it (the UNOSAT flood polygons). */
export interface FloodPolygons {
  features: { geometry: { type: string; coordinates: unknown } }[];
}

export interface MapInputs {
  blockId: string;
  /** The block's name from the registry, used while the server has no summary of it. */
  areaName: { es: string; en: string };
  terrain: TerrainGrid;
  weatherNow: Weather;
  weather2023: Weather;
  pumps: Pump[];
  places: Place[];
  basins: Basin[];
  districts: District[];
  validationNow: ValidationNow;
  validation2023: Validation2023;
  unosat: FloodPolygons;
  reports: Report[];
  summary: Summary | null;
}

const file = <T>(name: string) => fetchJson<T>(`/data/files/${name}`);

/** The block's terrain: the main block's file, or the terrain the server cropped for another block (/data/terrain/<id>). */
export async function loadTerrain(blockId: string): Promise<TerrainGrid> {
  if (blockId === "b0_0") return mapTerrain(await file<RawTerrain>("relieve-fabdem.json"), "FABDEM V1-2 (relieve-fabdem.json)");
  return mapTerrain(await fetchJson<RawTerrain>(`/data/terrain/${blockId}`), `FABDEM V1-2 (terrain-${blockId}.json)`);
}

async function loadAreaName(blockId: string): Promise<{ es: string; en: string }> {
  if (blockId === "b0_0") return { es: "Centro de Piura", en: "Downtown Piura" };
  try {
    const body = await fetchJson<{ areas: { id: string; name: { es: string; en: string } }[] }>("/api/areas", { retries: 1 });
    return body.areas.find((a) => a.id === blockId)?.name ?? { es: `Bloque ${blockId}`, en: `Block ${blockId}` };
  } catch {
    return { es: `Bloque ${blockId}`, en: `Block ${blockId}` };
  }
}

/** The weather of the last calculation: the saved live response, or the stored backup when there is none (the server decides). */
export async function loadWeatherNow(): Promise<Weather> {
  return mapWeatherBackup(await fetchJson<RawWeatherFile>("/data/weather"));
}

export async function loadReports(): Promise<Report[]> {
  const body = await fetchJson<{ reports: RawApiReport[] }>("/api/reports");
  return mapApiReports(body.reports);
}

export async function loadSummaryOrNull(blockId: string): Promise<Summary | null> {
  try {
    return await fetchJson<Summary>(`/data/summary/${blockId}`);
  } catch {
    return null;
  }
}

export async function loadMapInputs(blockId = "b0_0"): Promise<MapInputs> {
  const [terrain, weatherNow, weather2023, pumps, places, basins, districts, validationNow, validation2023, unosat, reports, summary, areaName] = await Promise.all([
    loadTerrain(blockId),
    loadWeatherNow(),
    file<RawWeatherFile>("clima-piura-2023.json").then(mapWeather2023),
    file<RawPumpFile>("bombeo-2026.json").then(mapPumps),
    file<RawPlaceFile>("lugares-concurridos.geojson").then(mapPlaces),
    file<RawBasinFile>("cuencas-ciegas.geojson").then(mapBasins),
    file<RawDistrictFile>("dengue-distritos-2026.geojson").then(mapDistricts),
    file<RawValidationNow>("validacion-ahora.json").then(mapValidationNow),
    file<RawValidation2023>("validacion-2023.json").then(mapValidation2023),
    file<FloodPolygons>("inundacion-unosat-2023.geojson"),
    loadReports(),
    loadSummaryOrNull(blockId),
    loadAreaName(blockId),
  ]);
  return { blockId, areaName, terrain, weatherNow, weather2023, pumps, places, basins, districts, validationNow, validation2023, unosat, reports, summary };
}
