// Crops a block's terrain from the 1 × 1 degree mosaic, in the format of relieve-fabdem.json, into the data folder (terrain-<id>.json).
// The main block keeps its file in assets/data/.
import fs from "node:fs";
import path from "node:path";
import { fromFile } from "geotiff";
import { assetsDir } from "../env";
import { dataPath, readJson, writeJson } from "../data-dir";
import { ensureMosaic } from "../terrain-source";
import { BLOCK_SIDE, blockBounds, blockCellMeters, blockInMosaic, blockOffsets, blockPixel } from "../../model/blocks";
import type { RawTerrain } from "../../model/asset-mappers";

export interface TerrainFile extends RawTerrain {
  fuente: string;
  descargado: string | null;
  zona: string;
  orden: string;
}

const MAIN_FILE = () => path.join(assetsDir(), "data", "relieve-fabdem.json");

export function terrainPath(id: string): string {
  return id === "b0_0" ? MAIN_FILE() : dataPath(`terrain-${id}.json`);
}

export function terrainReady(id: string): boolean {
  return fs.existsSync(terrainPath(id));
}

export function readTerrainFile(id: string): TerrainFile | null {
  return readJson<TerrainFile>(terrainPath(id));
}

/** Reads the block's 135 × 135 heights from the mosaic and writes terrain-<id>.json. Returns the file. */
export async function cropTerrain(id: string): Promise<TerrainFile> {
  const offsets = blockOffsets(id);
  if (!offsets || !blockInMosaic(offsets.east, offsets.south)) throw new Error(`El bloque ${id} queda fuera del mosaico de relieve.`);
  const { x, y } = blockPixel(offsets.east, offsets.south);
  const tiff = await fromFile(await ensureMosaic());
  try {
    const image = await tiff.getImage();
    const [band] = (await image.readRasters({ window: [x, y, x + BLOCK_SIDE, y + BLOCK_SIDE] })) as unknown as ArrayLike<number>[];
    const z: number[] = new Array(BLOCK_SIDE * BLOCK_SIDE);
    for (let i = 0; i < z.length; i++) {
      const v = band[i];
      if (!Number.isFinite(v) || v < -50) throw new Error(`El recorte del bloque ${id} tiene huecos.`);
      z[i] = Math.round(v * 100) / 100;
    }
    const main = readJson<TerrainFile>(MAIN_FILE());
    const bounds = blockBounds(offsets.east, offsets.south);
    const file: TerrainFile = {
      fuente: main?.fuente ?? "FABDEM V1-2, CC BY-NC-SA 4.0",
      descargado: main?.descargado ?? null,
      zona: `Bloque ${id} de Piura (recortado del mismo mosaico)`,
      norte: bounds.north,
      sur: bounds.south,
      oeste: bounds.west,
      este: bounds.east,
      columnas: BLOCK_SIDE,
      filas: BLOCK_SIDE,
      celda_m: blockCellMeters(bounds),
      orden: main?.orden ?? "filas de norte a sur, columnas de oeste a este; metros sobre el nivel del mar",
      z,
    };
    if (id !== "b0_0") writeJson(terrainPath(id), file);
    return file;
  } finally {
    tiff.close?.();
  }
}
