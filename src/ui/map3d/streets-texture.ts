// The streets of Esri World Dark Gray Base, stitched into one 2048 px canvas covering the block (BRIEF.md section 6).
import type { TerrainGrid } from "@/model/types";

export const TILE_URL = "https://services.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";
export const STREETS_ZOOM = 16;
export const STREETS_SIZE = 2048;

function tileX(lon: number, z: number): number {
  return ((lon + 180) / 360) * 2 ** z;
}
function tileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z;
}

function loadTile(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

export interface StreetsResult {
  canvas: HTMLCanvasElement | null;
  /** Tiles that loaded and tiles asked for. When none loaded, the relief shows without streets. */
  loaded: number;
  asked: number;
}

export async function buildStreets(terrain: TerrainGrid): Promise<StreetsResult> {
  const z = STREETS_ZOOM;
  const x0 = tileX(terrain.west, z);
  const x1 = tileX(terrain.east, z);
  const y0 = tileY(terrain.north, z);
  const y1 = tileY(terrain.south, z);
  const jobs: { tx: number; ty: number; image: Promise<HTMLImageElement | null> }[] = [];
  for (let ty = Math.floor(y0); ty <= Math.floor(y1); ty++) {
    for (let tx = Math.floor(x0); tx <= Math.floor(x1); tx++) {
      jobs.push({ tx, ty, image: loadTile(TILE_URL.replace("{z}", String(z)).replace("{y}", String(ty)).replace("{x}", String(tx))) });
    }
  }
  const images = await Promise.all(jobs.map((j) => j.image));
  const canvas = document.createElement("canvas");
  canvas.width = STREETS_SIZE;
  canvas.height = STREETS_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { canvas: null, loaded: 0, asked: jobs.length };
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, STREETS_SIZE, STREETS_SIZE);
  ctx.filter = "contrast(1.6) brightness(1.05)";
  let loaded = 0;
  const sx = STREETS_SIZE / (x1 - x0);
  const sy = STREETS_SIZE / (y1 - y0);
  jobs.forEach((job, i) => {
    const image = images[i];
    if (!image) return;
    loaded++;
    ctx.drawImage(image, (job.tx - x0) * sx, (job.ty - y0) * sy, sx, sy);
  });
  return { canvas: loaded > 0 ? canvas : null, loaded, asked: jobs.length };
}
