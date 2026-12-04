// Aedes aegypti: temperature-driven biology of Mordecai et al. 2017, PLoS NTD 11(4): e0005568, supplementary text S2, table B.
// Chain: temperature traits -> relative R0 -> cohorts per cell and day -> transmission risk -> 7-day risk.
import { PUDDLE_M } from "./water";

// ---------------------------------------------------------------- temperature responses

type Response = (t: number) => number;

/** Brière: c T (T - T0) sqrt(Tm - T), zero outside (T0, Tm). */
function briere(c: number, t0: number, tm: number): Response {
  return (t) => (t > t0 && t < tm ? c * t * (t - t0) * Math.sqrt(tm - t) : 0);
}

/** Quadratic: c (T - T0)(T - Tm) with c negative, zero outside (T0, Tm). */
function quadratic(c: number, t0: number, tm: number): Response {
  return (t) => (t > t0 && t < tm ? c * (t - t0) * (t - tm) : 0);
}

export const traits = {
  /** Bites per day. */
  a: briere(2.02e-4, 13.35, 40.08),
  /** Eggs per female per day. */
  efd: briere(8.56e-3, 14.58, 34.61),
  /** Egg-to-adult survival. */
  pea: quadratic(-5.99e-3, 13.56, 38.29),
  /** Egg-to-adult development rate, 1 / days. */
  mdr: briere(7.86e-5, 11.36, 39.17),
  /** Adult lifespan, days. */
  lf: quadratic(-1.48e-1, 9.16, 37.73),
  /** Infected mosquito infects a person. */
  b: briere(8.49e-4, 17.05, 35.83),
  /** Mosquito gets infected when biting. */
  c: briere(4.91e-4, 12.22, 37.46),
  /** 1 / virus incubation in the mosquito. */
  pdr: briere(6.65e-5, 10.68, 45.9),
};

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Relative R0 before normalization: equation 1 of the paper, with mu = 1 / lf. */
export function rawR0(t: number): number {
  const lf = traits.lf(t);
  const pdr = traits.pdr(t);
  if (!(lf > 0) || !(pdr > 0)) return 0;
  const mu = 1 / lf;
  const a = traits.a(t);
  const b = clamp01(traits.b(t));
  const c = clamp01(traits.c(t));
  const pea = clamp01(traits.pea(t));
  const value = (a * a * b * c * Math.exp(-mu / pdr) * traits.efd(t) * pea * traits.mdr(t)) / (mu * mu * mu);
  return value > 0 ? Math.sqrt(value) : 0;
}

/** Maximum of a response over 10 to 40 degrees C in steps of 0.01. */
function maxOver(f: Response): { max: number; at: number } {
  let max = 0;
  let at = 10;
  for (let i = 0; i <= 3000; i++) {
    const t = 10 + i / 100;
    const v = f(t);
    if (v > max) {
      max = v;
      at = t;
    }
  }
  return { max, at };
}

const R0_PEAK = maxOver(rawR0);
const EFD_PEAK = maxOver(traits.efd);

/** Temperature where relative R0 peaks (29.0 degrees C). */
export const R0_BEST_TEMPERATURE = R0_PEAK.at;

/** R0 divided by its maximum over 10 to 40 degrees C. */
export function relativeR0(t: number): number {
  return R0_PEAK.max > 0 ? rawR0(t) / R0_PEAK.max : 0;
}

/** Eggs per female per day divided by its maximum over 10 to 40 degrees C. */
export function relativeEfd(t: number): number {
  return EFD_PEAK.max > 0 ? traits.efd(t) / EFD_PEAK.max : 0;
}

// ---------------------------------------------------------------- cohorts

const EMERGE_FROM = 0.85;
const EMERGE_TO = 1.15;

/** Smoothstep 3x^2 - 2x^3 between 85 % and 115 % of development. */
function emerged(progress: number): number {
  const x = (progress - EMERGE_FROM) / (EMERGE_TO - EMERGE_FROM);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return 3 * x * x - 2 * x * x * x;
}

/**
 * A cohort is born at the end of a day on which a cell holds water. Its development and its survival depend only on the
 * temperatures after its birth, so they are the same in every cell. A cell's cohorts are all those born since the last day
 * it was dry, which makes a cell's emergence on day d the sum, over the birth days since its wet run began, of a global
 * table. This is the cohort rule of BRIEF.md, computed once per birth day instead of once per cell.
 *
 * Returns F where F[s][d] is the adults that emerge on day d from cohorts born on days s to d - 1.
 */
export function emergenceTable(temps: number[]): Float64Array[] {
  const days = temps.length;
  const mdr = temps.map((t) => traits.mdr(t));
  // pEA^MDR: a cohort keeps pEA of its weight over a full development at constant temperature
  const survive = temps.map((t, i) => {
    const pea = clamp01(traits.pea(t));
    return pea > 0 ? Math.pow(pea, mdr[i]) : 0;
  });
  const born = temps.map((t) => relativeEfd(t));
  const each: Float64Array[] = [];
  for (let b = 0; b < days; b++) {
    const row = new Float64Array(days);
    let progress = 0;
    let weight = born[b];
    for (let d = b + 1; d < days; d++) {
      const next = progress + mdr[d];
      weight *= survive[d];
      row[d] = weight * (emerged(next) - emerged(progress));
      progress = next;
      if (progress >= EMERGE_TO) break;
    }
    each.push(row);
  }
  const table: Float64Array[] = new Array(days);
  const empty = new Float64Array(days);
  for (let s = days - 1; s >= 0; s--) {
    const row = new Float64Array(days);
    const below = s + 1 < days ? table[s + 1] : empty;
    for (let d = s + 1; d < days; d++) row[d] = each[s][d] + below[d];
    table[s] = row;
  }
  return table;
}

/**
 * Reading of the cohort rule that BRIEF.md leaves open. The text says to update the existing cohorts first, then to kill them when the cell
 * is dry. With emergeOnDyingDay true (the literal order) cohorts emerge on the day their cell dries. With false they die first and
 * nothing emerges that day. See the hand-over of spec 1.
 */
export const MOSQUITO_RULES = { emergeOnDyingDay: true };

export interface MosquitoSeason {
  /** Transmission risk per cell and day: emerging adults x relative R0(T). */
  risk: Float32Array[];
  /** Sum of the risk over the last 7 days (fewer at the start). */
  risk7: Float32Array[];
  /** Sum over all cells of the 7-day risk, per day. */
  city7: Float64Array;
}

/**
 * Cohorts per cell and day. `endDepth` is the end-of-day depth per day (after corrections), `river` marks river cells.
 * On each day the cohorts that exist at its start emerge first. Then, when the cell holds water of 2 cm or more and is
 * not river, a new cohort is born. Otherwise all its cohorts die.
 */
export function runMosquitoes(endDepth: Float32Array[], river: Uint8Array, temps: number[]): MosquitoSeason {
  const days = endDepth.length;
  const cells = river.length;
  const table = emergenceTable(temps);
  const r0 = temps.map((t) => relativeR0(t));
  const runStart = new Int16Array(cells).fill(-1);
  const risk: Float32Array[] = [];
  const risk7: Float32Array[] = [];
  const city7 = new Float64Array(days);

  for (let d = 0; d < days; d++) {
    const today = new Float32Array(cells);
    const depth = endDepth[d];
    for (let q = 0; q < cells; q++) {
      const s = runStart[q];
      const wet = depth[q] >= PUDDLE_M && river[q] === 0;
      if (s >= 0 && (wet || MOSQUITO_RULES.emergeOnDyingDay)) today[q] = table[s][d] * r0[d];
      if (wet) {
        if (s < 0) runStart[q] = d;
      } else {
        runStart[q] = -1;
      }
    }
    risk.push(today);
    const week = new Float32Array(cells);
    const from = Math.max(0, d - 6);
    let total = 0;
    for (let q = 0; q < cells; q++) {
      let sum = 0;
      for (let k = from; k <= d; k++) sum += risk[k][q];
      week[q] = sum;
      total += sum;
    }
    risk7.push(week);
    city7[d] = total;
  }
  return { risk, risk7, city7 };
}

/**
 * Normalizer of the 7-day risk: the 95th percentile of its positive values on the days `fromDay` to `toDay`, sampling every
 * 7th cell (index 0, 7, 14...). The value at position floor(0.95 N) of the sorted list, or 1 when there are none.
 */
export function percentile95(risk7: Float32Array[], fromDay: number, toDay: number): number {
  const values: number[] = [];
  for (let d = Math.max(0, fromDay); d <= Math.min(risk7.length - 1, toDay); d++) {
    const day = risk7[d];
    for (let q = 0; q < day.length; q += 7) if (day[q] > 0) values.push(day[q]);
  }
  if (values.length === 0) return 1;
  values.sort((x, y) => x - y);
  return values[Math.min(values.length - 1, Math.floor(0.95 * values.length))];
}

/** Days from emergence to the first cases: 2 days (to the first bite) + 1 / PDR(T) + 5.9 days of human incubation (Chan and Johansson 2012), rounded. */
export function caseDelayDays(temperature: number): number | null {
  const pdr = traits.pdr(temperature);
  if (!(pdr > 0)) return null;
  return Math.round(2 + 1 / pdr + 5.9);
}
