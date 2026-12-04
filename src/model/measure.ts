// Measuring the model fairly (BRIEF.md section 4): hits, blind basins (AUC), press places.
import { cellOf } from "./terrain";
import { ParkMiller } from "./prng";
import { PUDDLE_M } from "./water";
import type { Basin, PressPlace, ReportSummary, SeasonResult, TerrainGrid } from "./types";

/** Longest run of consecutive days with end-of-day water of 2 cm or more, per cell, over days 0 to `lastDay`. */
export function longestRuns(season: SeasonResult, lastDay: number): Int16Array {
  const cells = season.river.length;
  const best = new Int16Array(cells);
  const current = new Int16Array(cells);
  for (let d = 0; d <= Math.min(lastDay, season.endDepth.length - 1); d++) {
    const depth = season.endDepth[d];
    for (let q = 0; q < cells; q++) {
      if (depth[q] >= PUDDLE_M) {
        const run = current[q] + 1;
        current[q] = run;
        if (run > best[q]) best[q] = run;
      } else {
        current[q] = 0;
      }
    }
  }
  return best;
}

const DISK_RADIUS = 3;

/** Score of a place: the longest run in any cell within a disk of radius 3 cells. */
export function diskScore(runs: Int16Array, columns: number, rows: number, cell: number): number {
  const r0 = Math.floor(cell / columns);
  const c0 = cell - r0 * columns;
  let best = 0;
  for (let dr = -DISK_RADIUS; dr <= DISK_RADIUS; dr++) {
    const r = r0 + dr;
    if (r < 0 || r >= rows) continue;
    for (let dc = -DISK_RADIUS; dc <= DISK_RADIUS; dc++) {
      if (dr * dr + dc * dc > DISK_RADIUS * DISK_RADIUS) continue;
      const c = c0 + dc;
      if (c < 0 || c >= columns) continue;
      const v = runs[r * columns + c];
      if (v > best) best = v;
    }
  }
  return best;
}

export const RANDOM_CELLS = 3000;
export const RANDOM_SEED = 12345;

/**
 * AUC of the blind basins against 3,000 random non-river cells (Park-Miller, seed 12345, x first, then y). Ties count half; 0.5 is chance.
 * Returns null when no basin falls inside the block.
 */
export function basinAuc(
  terrain: TerrainGrid,
  river: Uint8Array,
  runs: Int16Array,
  basins: Basin[],
): { auc: number | null; count: number } {
  const { columns, rows } = terrain;
  const basinScores: number[] = [];
  for (const basin of basins) {
    const cell = cellOf(terrain, basin.lat, basin.lon);
    if (cell >= 0) basinScores.push(diskScore(runs, columns, rows, cell));
  }
  if (basinScores.length === 0) return { auc: null, count: 0 };

  // Each try draws x = floor(value x columns) and then y = floor(value x rows); a river cell is drawn again.
  const rng = new ParkMiller(RANDOM_SEED);
  const randomScores: number[] = [];
  while (randomScores.length < RANDOM_CELLS) {
    const x = rng.below(columns);
    const y = rng.below(rows);
    const cell = y * columns + x;
    if (river[cell] === 1) continue;
    randomScores.push(diskScore(runs, columns, rows, cell));
  }
  let sum = 0;
  for (const b of basinScores) {
    for (const r of randomScores) sum += b > r ? 1 : b === r ? 0.5 : 0;
  }
  return { auc: sum / (basinScores.length * randomScores.length), count: basinScores.length };
}

/** Press places of 2026 count as wet when the day's highest depth is 2 cm or more in their 3 x 3 cells on the event day +/- 1. */
export function pressWetNow(terrain: TerrainGrid, season: SeasonResult, places: PressPlace[], eventDate: string): number {
  const event = season.dates.indexOf(eventDate);
  if (event < 0) return 0;
  const { columns, rows } = terrain;
  let wet = 0;
  for (const place of places) {
    const cell = cellOf(terrain, place.lat, place.lon);
    if (cell < 0) continue;
    const r0 = Math.floor(cell / columns);
    const c0 = cell - r0 * columns;
    let found = false;
    for (let d = Math.max(0, event - 1); d <= Math.min(season.dates.length - 1, event + 1) && !found; d++) {
      const max = season.maxDepth[d];
      for (let r = Math.max(0, r0 - 1); r <= Math.min(rows - 1, r0 + 1) && !found; r++) {
        for (let c = Math.max(0, c0 - 1); c <= Math.min(columns - 1, c0 + 1); c++) {
          if (max[r * columns + c] >= PUDDLE_M) {
            found = true;
            break;
          }
        }
      }
    }
    if (found) wet++;
  }
  return wet;
}

/** Press places of 2023 count as wet when their 3 x 3 cells hold water 3 or more days in a row. */
export function pressWetRuns(terrain: TerrainGrid, runs: Int16Array, places: PressPlace[]): number {
  const { columns, rows } = terrain;
  let wet = 0;
  for (const place of places) {
    const cell = cellOf(terrain, place.lat, place.lon);
    if (cell < 0) continue;
    const r0 = Math.floor(cell / columns);
    const c0 = cell - r0 * columns;
    let found = false;
    for (let r = Math.max(0, r0 - 1); r <= Math.min(rows - 1, r0 + 1) && !found; r++) {
      for (let c = Math.max(0, c0 - 1); c <= Math.min(columns - 1, c0 + 1); c++) {
        if (runs[r * columns + c] >= 3) {
          found = true;
          break;
        }
      }
    }
    if (found) wet++;
  }
  return wet;
}

export interface HitCounts {
  judged: number;
  hitsAlone: number;
  hitsWithReports: number;
  falseAlarmsAlone: number;
  missedAlone: number;
  falseAlarmsWithReports: number;
  missedWithReports: number;
}

export function countHits(reports: ReportSummary[]): HitCounts {
  const counts: HitCounts = {
    judged: 0,
    hitsAlone: 0,
    hitsWithReports: 0,
    falseAlarmsAlone: 0,
    missedAlone: 0,
    falseAlarmsWithReports: 0,
    missedWithReports: 0,
  };
  for (const r of reports) {
    if (!r.judged) continue;
    counts.judged++;
    if (r.outcomeAlone === "hit") counts.hitsAlone++;
    else if (r.outcomeAlone === "false_alarm") counts.falseAlarmsAlone++;
    else if (r.outcomeAlone === "missed") counts.missedAlone++;
    if (r.outcomeWithReports === "hit") counts.hitsWithReports++;
    else if (r.outcomeWithReports === "false_alarm") counts.falseAlarmsWithReports++;
    else if (r.outcomeWithReports === "missed") counts.missedWithReports++;
  }
  return counts;
}
