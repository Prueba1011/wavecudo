// Reads the sourced files in assets/data/. The mapping of their Spanish field names to English lives in src/model/asset-mappers.ts,
// shared with the 3D page. Nothing here writes to assets/.
import fs from "node:fs";
import path from "node:path";
import { assetsDir } from "./env";
import {
  mapBasins,
  mapDistricts,
  mapPlaces,
  mapPumps,
  mapSeedReports,
  mapTerrain,
  mapValidation2023,
  mapValidationNow,
  mapWeather2023,
  mapWeatherBackup,
  type RawBasinFile,
  type RawDistrictFile,
  type RawPlaceFile,
  type RawPumpFile,
  type RawSeedReport,
  type RawTerrain,
  type RawValidation2023,
  type RawValidationNow,
  type RawWeatherFile,
} from "../model/asset-mappers";
import type { Basin, District, Place, Pump, Report, TerrainGrid, Validation2023, ValidationNow, Weather } from "../model/types";

function readText(name: string): string {
  return fs.readFileSync(path.join(assetsDir(), "data", name), "utf8");
}
function readJsonFile<T>(name: string): T {
  return JSON.parse(readText(name)) as T;
}

/** The terrain of the main block, from relieve-fabdem.json. */
export function loadMainTerrain(): TerrainGrid {
  return mapTerrain(readJsonFile<RawTerrain>("relieve-fabdem.json"), "FABDEM V1-2 (relieve-fabdem.json)");
}
/** Maps a terrain file in the format of relieve-fabdem.json. Also used for the cropped blocks of spec 6. */
export function terrainFromRaw(raw: RawTerrain, source: string): TerrainGrid {
  return mapTerrain(raw, source);
}
export function loadWeatherBackup(): Weather {
  return mapWeatherBackup(readJsonFile<RawWeatherFile>("clima-ahora.json"));
}
export function loadWeather2023(): Weather {
  return mapWeather2023(readJsonFile<RawWeatherFile>("clima-piura-2023.json"));
}
export function loadPumps(): Pump[] {
  return mapPumps(readJsonFile<RawPumpFile>("bombeo-2026.json"));
}
export function loadPlaces(): Place[] {
  return mapPlaces(readJsonFile<RawPlaceFile>("lugares-concurridos.geojson"));
}
export function loadBasins(): Basin[] {
  return mapBasins(readJsonFile<RawBasinFile>("cuencas-ciegas.geojson"));
}
export function loadDistricts(): District[] {
  return mapDistricts(readJsonFile<RawDistrictFile>("dengue-distritos-2026.geojson"));
}
export function loadValidationNow(): ValidationNow {
  return mapValidationNow(readJsonFile<RawValidationNow>("validacion-ahora.json"));
}
export function loadValidation2023(): Validation2023 {
  return mapValidation2023(readJsonFile<RawValidation2023>("validacion-2023.json"));
}
/** The 35 reports taken from the news. */
export function loadSeedReports(): Report[] {
  const lines: RawSeedReport[] = [];
  for (const line of readText("reports-seed.jsonl").split(/\r?\n/)) {
    if (line.trim().length > 0) lines.push(JSON.parse(line) as RawSeedReport);
  }
  return mapSeedReports(lines);
}
