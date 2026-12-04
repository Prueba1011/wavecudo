// GPU against CPU (`?test`). The three conditions are fixed by the user and are not parameters:
//   1. the largest end-of-day depth difference over all cells and days is 2 mm or less,
//   2. every zone has the same level in the current week and in each of the next 2 weeks,
//   3. the hit counts (model alone, and with earlier reports) are equal.
// The balance of each engine must also stay below 0.1 %.
import { BALANCE_LIMIT } from "@/model/sim-season";
import { levelOf } from "@/model/zones";
import type { DayResults } from "@/gpu/engine";
import type { Level } from "@/model/types";
import type { NowAnalysis, NowWater } from "./simulation";

/** 2 mm, in meters. */
export const MAX_DEPTH_DIFFERENCE_M = 0.002;

export interface EngineSide {
  water: NowWater;
  analysis: NowAnalysis;
}

export interface Comparison {
  /** Largest end-of-day depth difference, millimeters, with the day and the cell where it happens (the corrected run decides; the model-alone run is checked as well). */
  maxDiffMm: number;
  maxDiffDate: string;
  maxDiffCell: { row: number; column: number };
  maxDiffRun: "corrected" | "alone";
  depthAgrees: boolean;
  /** Zones whose level differs in the current week or one of the next 2. */
  levelDiffs: { zone: string; week: number; a: Level; b: Level }[];
  levelsAgree: boolean;
  hits: { a: { alone: number; withReports: number }; b: { alone: number; withReports: number }; judged: number };
  hitsAgree: boolean;
  balance: { a: number; b: number };
  balanceAgrees: boolean;
  runMs: { a: number; b: number };
  engines: { a: string; b: string };
}

function largestDifference(a: DayResults, b: DayResults): { diff: number; day: number; cell: number } {
  let best = { diff: 0, day: 0, cell: 0 };
  const days = Math.min(a.endDepth.length, b.endDepth.length);
  for (let d = 0; d < days; d++) {
    const x = a.endDepth[d];
    const y = b.endDepth[d];
    for (let q = 0; q < x.length; q++) {
      const diff = Math.abs(x[q] - y[q]);
      if (diff > best.diff) best = { diff, day: d, cell: q };
    }
  }
  return best;
}

/** Weeks to compare: the current week and the next 2, as indexes of the summary's weeks. */
function weekIndexes(analysis: NowAnalysis): number[] {
  const weeks = analysis.summary.weeks;
  const current = Math.max(0, weeks.findIndex((w) => w.current));
  return [current, current + 1, current + 2].filter((w) => w < weeks.length);
}

export function compareEngines(a: EngineSide, b: EngineSide): Comparison {
  const corrected = largestDifference(a.water.corrected, b.water.corrected);
  const alone = largestDifference(a.water.alone, b.water.alone);
  const worst = alone.diff > corrected.diff ? { ...alone, run: "alone" as const } : { ...corrected, run: "corrected" as const };
  const columns = a.water.corrected.columns;
  const dates = a.water.corrected.dates;

  const levelDiffs: Comparison["levelDiffs"] = [];
  const weeks = weekIndexes(a.analysis);
  const zonesB = new Map(b.analysis.summary.zones.map((z) => [z.id, z]));
  for (const zone of a.analysis.summary.zones) {
    const other = zonesB.get(zone.id);
    if (!other) continue;
    for (const w of weeks) {
      const la = levelOf(zone.mosquitoByWeek[w]);
      const lb = levelOf(other.mosquitoByWeek[w]);
      if (la !== lb) levelDiffs.push({ zone: zone.id, week: w, a: la, b: lb });
    }
    if (zone.alert.level !== other.alert.level) levelDiffs.push({ zone: zone.id, week: -1, a: zone.alert.level, b: other.alert.level });
  }

  const ma = a.analysis.summary.measurement;
  const mb = b.analysis.summary.measurement;
  const hitsAgree = ma.hitsAlone === mb.hitsAlone && ma.hitsWithReports === mb.hitsWithReports && ma.judged === mb.judged;
  const balanceA = Math.max(a.water.alone.worstBalanceError, a.water.corrected.worstBalanceError);
  const balanceB = Math.max(b.water.alone.worstBalanceError, b.water.corrected.worstBalanceError);
  return {
    maxDiffMm: worst.diff * 1000,
    maxDiffDate: dates[worst.day],
    maxDiffCell: { row: Math.floor(worst.cell / columns), column: worst.cell % columns },
    maxDiffRun: worst.run,
    depthAgrees: worst.diff <= MAX_DEPTH_DIFFERENCE_M,
    levelDiffs,
    levelsAgree: levelDiffs.length === 0,
    hits: {
      a: { alone: ma.hitsAlone, withReports: ma.hitsWithReports },
      b: { alone: mb.hitsAlone, withReports: mb.hitsWithReports },
      judged: ma.judged,
    },
    hitsAgree,
    balance: { a: balanceA, b: balanceB },
    balanceAgrees: balanceA < BALANCE_LIMIT && balanceB < BALANCE_LIMIT,
    runMs: { a: a.water.alone.runMs + a.water.corrected.runMs, b: b.water.alone.runMs + b.water.corrected.runMs },
    engines: { a: a.water.corrected.engine, b: b.water.corrected.engine },
  };
}
