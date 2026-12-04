// Dates, numbers and short templates for the pages, per language.
import type { Lang } from "@/model/types";
import { dayNumber, fromDayNumber, shortDate } from "@/model/calendar";

export type { Lang };

const MONTHS_LONG: Record<Lang, string[]> = {
  es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};
const MONTHS_DOT: string[] = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "sep.", "oct.", "nov.", "dic."];
const MONTHS_EN: string[] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export { shortDate };

/** "11 de diciembre" or "December 11". */
export function longDate(date: string, lang: Lang): string {
  const month = Number(date.slice(5, 7)) - 1;
  const day = Number(date.slice(8, 10));
  return lang === "es" ? `${day} de ${MONTHS_LONG.es[month]}` : `${MONTHS_LONG.en[month]} ${day}`;
}

/** "3 dic. 2026" or "Dec 3, 2026". */
export function dateWithYear(date: string, lang: Lang): string {
  const year = date.slice(0, 4);
  const month = Number(date.slice(5, 7)) - 1;
  const day = Number(date.slice(8, 10));
  return lang === "es" ? `${day} ${MONTHS_DOT[month]} ${year}` : `${MONTHS_EN[month]} ${day}, ${year}`;
}

/** Day number and month word for the poster: "11" and "DIC". */
export function dayMonth(date: string, lang: Lang): { day: string; month: string } {
  const month = Number(date.slice(5, 7)) - 1;
  const word = lang === "es" ? MONTHS_DOT[month].replace(".", "") : MONTHS_EN[month];
  return { day: String(Number(date.slice(8, 10))), month: word.toUpperCase() };
}

/** "22 nov.–28 nov." or "Nov 22–Nov 28". */
export function weekRange(start: string, end: string, lang: Lang): string {
  const f = (d: string): string => (lang === "es" ? `${Number(d.slice(8, 10))} ${MONTHS_DOT[Number(d.slice(5, 7)) - 1]}` : `${MONTHS_EN[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`);
  return `${f(start)}–${f(end)}`;
}

/** Date and time in Lima: "3 dic. 2026, 14:05" or "Dec 3, 2026, 2:05 PM". */
export function dateTime(iso: string, lang: Lang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "es" ? "es-PE" : "en-US", {
    timeZone: "America/Lima",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

/** English: 1,213.5. Spanish: 1 213,5, as the fixed texts write numbers ("4,2 × 4,1 km", "100 000"). */
export function formatNumber(value: number, lang: Lang, digits = 0): string {
  const en = new Intl.NumberFormat("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);
  return lang === "es" ? en.replace(/,/g, " ").replace(".", ",") : en;
}

/** Replaces {name} placeholders. */
export function fill(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in params ? String(params[key]) : whole));
}

export function addDays(date: string, n: number): string {
  return fromDayNumber(dayNumber(date) + n);
}

export function daysBetween(a: string, b: string): number {
  return dayNumber(b) - dayNumber(a);
}