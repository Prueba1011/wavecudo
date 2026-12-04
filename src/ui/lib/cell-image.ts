// Cell layers drawn as images (BRIEF.md section 7 "Cell layers").
// The value of each 30 m cell (0 to 9) is interpolated bilinearly between neighboring cell centers at 6 pixels per cell, then turned into
// color classes, so puddles have rounded edges. The lowest class fades in over its edge. River cells stay clear.
import { decompressLayer } from "@/model/layers";

export type LayerKind = "water" | "mosquito";

export const PIXELS_PER_CELL = 6;

/** Colors from light to dark: water in 4 classes, mosquitoes in 3. Drawn multiplied over the map, so streets stay readable. */
export const CLASS_COLORS: Record<LayerKind, string[]> = {
  water: ["#9fc4f2", "#5b97e6", "#2a6fd6", "#0b3f9e"],
  mosquito: ["#f6a9c9", "#ee5e9b", "#b3125a"],
};

/** Smallest layer value of each class. Water: 2-10 cm (values 1 and 2), 10-30 cm (3 and 4), 30-50 cm (5), over 50 cm (6 or more). Mosquitoes: thirds. */
export const CLASS_FROM: Record<LayerKind, number[]> = {
  water: [1, 3, 5, 6],
  mosquito: [1, 4, 7],
};

interface Decoded {
  values: Uint8Array;
  river: Uint8Array;
}

/** Turns a layer string (today's layers as they are, week layers compressed) into numbers and a river mask. */
export function decodeLayer(layer: string, compressed: boolean): Decoded {
  const text = compressed ? decompressLayer(layer) : layer;
  const values = new Uint8Array(text.length);
  const river = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch === 114) river[i] = 1; // "r"
    else values[i] = ch - 48;
  }
  return { values, river };
}

function classOf(kind: LayerKind, v: number): { cls: number; alpha: number } | null {
  const from = CLASS_FROM[kind];
  for (let c = from.length - 1; c >= 0; c--) {
    if (v >= from[c]) return { cls: c, alpha: 1 };
  }
  // the lowest class fades in over its edge
  if (v > from[0] - 0.5) return { cls: 0, alpha: (v - (from[0] - 0.5)) / 0.5 };
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const cache = new Map<string, string>();

/** Builds the image of a layer as a PNG data URL. Each image is built once per page load. */
export function layerImage(cacheKey: string, kind: LayerKind, layer: string, compressed: boolean, columns: number, rows: number): string {
  const key = `${kind}:${cacheKey}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const { values, river } = decodeLayer(layer, compressed);
  const px = PIXELS_PER_CELL;
  const width = columns * px;
  const height = rows * px;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const image = ctx.createImageData(width, height);
  const colors = CLASS_COLORS[kind].map(hexToRgb);

  const at = (c: number, r: number): number => {
    const cc = Math.min(columns - 1, Math.max(0, c));
    const rr = Math.min(rows - 1, Math.max(0, r));
    const i = rr * columns + cc;
    return river[i] ? 0 : values[i];
  };

  for (let y = 0; y < height; y++) {
    const fy = (y + 0.5) / px - 0.5;
    const r0 = Math.floor(fy);
    const ty = fy - r0;
    const cellRow = Math.floor(y / px);
    for (let x = 0; x < width; x++) {
      const cellCol = Math.floor(x / px);
      if (river[cellRow * columns + cellCol]) continue;
      const fx = (x + 0.5) / px - 0.5;
      const c0 = Math.floor(fx);
      const tx = fx - c0;
      const v =
        at(c0, r0) * (1 - tx) * (1 - ty) + at(c0 + 1, r0) * tx * (1 - ty) + at(c0, r0 + 1) * (1 - tx) * ty + at(c0 + 1, r0 + 1) * tx * ty;
      const hit2 = classOf(kind, v);
      if (!hit2) continue;
      const [rr, gg, bb] = colors[hit2.cls];
      const o = (y * width + x) * 4;
      image.data[o] = rr;
      image.data[o + 1] = gg;
      image.data[o + 2] = bb;
      image.data[o + 3] = Math.round(220 * hit2.alpha);
    }
  }
  ctx.putImageData(image, 0, 0);
  const url = canvas.toDataURL("image/png");
  cache.set(key, url);
  return url;
}
