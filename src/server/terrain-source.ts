// Where the 1 x 1 degree terrain mosaic comes from: assets/dem/, then the data folder, then a download into the data folder.
// assets/ is read-only: a download never goes there.
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { assetsDir, dataDir, offline } from "./env";
import { ensureDir } from "./data-dir";

export const MOSAIC_NAME = "S06W081_FABDEM.tif";

export const MOSAIC_URL =
  "https://huggingface.co/datasets/pavelzaitsau/fabdem-v12/resolve/main/tiles/S10W090-N00W080_FABDEM_V1-2/S06W081_FABDEM_V1-2.tif";

/** Path of the mosaic when it is already on disk, else null. */
export function findMosaic(): string | null {
  const candidates = [path.join(assetsDir(), "dem", MOSAIC_NAME), path.join(dataDir(), "dem", MOSAIC_NAME)];
  for (const file of candidates) {
    try {
      if (fs.statSync(file).size > 0) return file;
    } catch {
      // try the next place
    }
  }
  return null;
}

/** Path of the mosaic, downloading it into the data folder when it is missing everywhere. */
export async function ensureMosaic(url: string = MOSAIC_URL): Promise<string> {
  const found = findMosaic();
  if (found) return found;
  if (offline()) throw new Error("Falta el mosaico de relieve y no hay conexión para descargarlo.");
  const target = path.join(dataDir(), "dem", MOSAIC_NAME);
  ensureDir(path.dirname(target));
  const temp = `${target}.download`;
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`No se pudo descargar el mosaico de relieve (${response.status}).`);
  }
  try {
    await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), fs.createWriteStream(temp));
    fs.renameSync(temp, target);
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
  return target;
}
