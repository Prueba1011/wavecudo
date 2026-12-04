// The only files from the data folder and from assets/ that the server hands out. Everything else answers 404.
import fs from "node:fs";
import path from "node:path";
import { assetsDir, dataDir } from "./env";
import { isAreaId } from "./summary-store";

/** Data files of assets/data/ that pages may read. The raw seed reports and keys are not in this list. */
const ASSET_FILES: Record<string, string> = {
  "relieve-fabdem.json": "application/json",
  "clima-ahora.json": "application/json",
  "clima-piura-2023.json": "application/json",
  "bombeo-2026.json": "application/json",
  "cuencas-ciegas.geojson": "application/geo+json",
  "dengue-distritos-2026.geojson": "application/geo+json",
  "inundacion-unosat-2023.geojson": "application/geo+json",
  "lugares-concurridos.geojson": "application/geo+json",
  "validacion-2023.json": "application/json",
  "validacion-ahora.json": "application/json",
};

export interface PublicFile {
  file: string;
  contentType: string;
}

function existing(file: string): PublicFile | null {
  try {
    return fs.statSync(file).isFile() ? { file, contentType: "" } : null;
  } catch {
    return null;
  }
}

export function summaryFile(area: string): PublicFile | null {
  if (!isAreaId(area)) return null;
  const found = existing(path.join(dataDir(), `summary-${area}.json`));
  return found ? { ...found, contentType: "application/json" } : null;
}

export function photoFile(name: string): PublicFile | null {
  if (!/^[0-9a-f]{12}\.jpg$/.test(name)) return null;
  const found = existing(path.join(dataDir(), "photos", name));
  return found ? { ...found, contentType: "image/jpeg" } : null;
}

export function assetFile(name: string): PublicFile | null {
  const type = Object.hasOwn(ASSET_FILES, name) ? ASSET_FILES[name] : undefined;
  if (!type) return null;
  const found = existing(path.join(assetsDir(), "data", name));
  return found ? { ...found, contentType: type } : null;
}

/** The weather the last calculation used, so the 3D page can run the water with the same rain: the last saved live response, else the stored backup (as the calculation does). */
export function weatherFile(): PublicFile | null {
  const found = existing(path.join(dataDir(), "weather-now.json")) ?? existing(path.join(assetsDir(), "data", "clima-ahora.json"));
  return found ? { ...found, contentType: "application/json" } : null;
}
