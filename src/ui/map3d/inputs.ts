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
import { fetchJson, HttpError } from "../lib/fetch";

/** A GeoJSON file as the page draws it (the UNOSAT flood polygons). */
export interface FloodPolygons {
  features: { geometry: { type: string; coordinates: unknown } }[];
}

export interface MapInputs {
  blockId: string;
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

/** The block's terrain. Block b0_0 is the main block (relieve-fabdem.json); other blocks arrive with spec 6. */
export async function loadTerrain(blockId: string): Promise<TerrainGrid> {
  if (blockId !== "b0_0") throw new Error(`Bloque desconocido: ${blockId}`);
  return mapTerrain(await file<RawTerrain>("relieve-fabdem.json"), "FABDEM V1-2 (relieve-fabdem.json)");
}

/** The weather of the last calculation. Without a saved live response the stored backup is used, as the server does. */
export async function loadWeatherNow(): Promise<Weather> {
  try {
    const saved = await fetchJson<RawWeatherFile & { descargado?: string }>("/data/weather", { retries: 0 });
    return mapWeatherBackup(saved);
  } catch (error) {
    if (!(error instanceof HttpError) || error.status !== 404) throw error;
    return mapWeatherBackup(await file<RawWeatherFile>("clima-ahora.json"));
  }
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
  const [terrain, weatherNow, weather2023, pumps, places, basins, districts, validationNow, validation2023, unosat, reports, summary] = await Promise.all([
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
  ]);
  return { blockId, terrain, weatherNow, weather2023, pumps, places, basins, districts, validationNow, validation2023, unosat, reports, summary };
}
