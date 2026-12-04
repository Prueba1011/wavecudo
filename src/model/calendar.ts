// Calendar helpers: Lima date, day arithmetic on YYYY-MM-DD strings, epidemiological weeks.
// Pure code, no Node imports: the 3D page uses it too.

const MS_PER_DAY = 86_400_000;

export interface EpiWeek {
  /** Epidemiological year the week belongs to. */
  year: number;
  /** Week number inside that year, starting at 1. */
  week: number;
  /** Sunday that starts the week, YYYY-MM-DD. */
  start: string;
}

/** Days since 1970-01-01 for a YYYY-MM-DD date. */
export function dayNumber(date: string): number {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function fromDayNumber(n: number): string {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  return fromDayNumber(dayNumber(date) + n);
}

/** Whole days from a to b (positive when b is later). */
export function daysBetween(a: string, b: string): number {
  return dayNumber(b) - dayNumber(a);
}

/** Day of the week, 0 = Sunday. */
export function weekday(date: string): number {
  return new Date(dayNumber(date) * MS_PER_DAY).getUTCDay();
}

/** The Lima date (UTC-5, no daylight saving) of a moment. */
export function limaDate(now: Date | number = Date.now()): string {
  const t = typeof now === "number" ? now : now.getTime();
  return new Date(t - 5 * 3_600_000).toISOString().slice(0, 10);
}

/** Lima time as YYYY-MM-DD and minutes since midnight. */
export function limaClock(now: Date | number = Date.now()): { date: string; minutes: number } {
  const t = typeof now === "number" ? now : now.getTime();
  const lima = new Date(t - 5 * 3_600_000);
  return { date: lima.toISOString().slice(0, 10), minutes: lima.getUTCHours() * 60 + lima.getUTCMinutes() };
}

/** Sunday that starts epidemiological week 1 of a year: the week that holds 4 January. */
function weekOneStart(year: number): number {
  const jan4 = dayNumber(`${year}-01-04`);
  const wd = new Date(jan4 * MS_PER_DAY).getUTCDay();
  return jan4 - wd;
}

/** Epidemiological week (Sunday to Saturday). Week 1 of 2026 starts on 4 January 2026. */
export function epiWeek(date: string): EpiWeek {
  const n = dayNumber(date);
  let year = Number(date.slice(0, 4));
  if (n >= weekOneStart(year + 1)) year += 1;
  else if (n < weekOneStart(year)) year -= 1;
  const first = weekOneStart(year);
  const index = Math.floor((n - first) / 7);
  return { year, week: index + 1, start: fromDayNumber(first + index * 7) };
}

/** Sunday that starts the epidemiological week of a date. */
export function weekStart(date: string): string {
  return fromDayNumber(dayNumber(date) - weekday(date));
}

/** Short month and day for texts: "Dec 10" in English, "10 dic" in Spanish. */
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_ES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function shortDate(date: string, lang: "es" | "en"): string {
  const month = Number(date.slice(5, 7)) - 1;
  const day = Number(date.slice(8, 10));
  return lang === "en" ? `${MONTHS_EN[month]} ${day}` : `${day} ${MONTHS_ES[month]}`;
}
