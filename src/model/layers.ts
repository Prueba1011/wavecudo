// Map layers for the pages: one character per cell (BRIEF.md section 4 "Map layers for pages").
// Water: the number of cutoffs among 0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1 and 1.5 m that the depth reaches (0 to 9).
// Mosquitoes: min(9, round(v x 9)). River cells are "r". Week layers are compressed: runs of 4 or more zeros become
// ".length." with the length in base 36.

const WATER_CUTOFFS = [0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5].map(Math.fround);

export function waterChar(depthM: number): string {
  let n = 0;
  for (const cutoff of WATER_CUTOFFS) if (depthM >= cutoff) n++;
  return String(n);
}

export function mosquitoChar(value: number): string {
  return String(Math.min(9, Math.max(0, Math.round(value * 9))));
}

/** One character per cell, river cells as "r". */
export function encodeLayer(values: ArrayLike<number>, river: Uint8Array, toChar: (v: number) => string): string {
  const chars: string[] = new Array(river.length);
  for (let q = 0; q < river.length; q++) chars[q] = river[q] === 1 ? "r" : toChar(values[q]);
  return chars.join("");
}

/** Replaces runs of 4 or more zeros with `.length.` in base 36. */
export function compressLayer(layer: string): string {
  return layer.replace(/0{4,}/g, (run) => `.${run.length.toString(36)}.`);
}

export function decompressLayer(layer: string): string {
  return layer.replace(/\.([0-9a-z]+)\./g, (_, len: string) => "0".repeat(parseInt(len, 36)));
}
