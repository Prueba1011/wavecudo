// Reasons and suggested actions for each zone, in Spanish and English, built from the same numbers (BRIEF.md section 4 "Priority").
import { shortDate } from "./calendar";
import type { Bilingual, ExposedPlace, Lang, Level } from "./types";

export interface PlaceCounts {
  schools: number;
  universities: number;
  health: number;
  markets: number;
}

export function countPlaces(places: ExposedPlace[]): PlaceCounts {
  const counts: PlaceCounts = { schools: 0, universities: 0, health: 0, markets: 0 };
  for (const p of places) {
    if (p.kind === "school") counts.schools++;
    else if (p.kind === "university") counts.universities++;
    else if (p.kind === "health") counts.health++;
    else counts.markets++;
  }
  return counts;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function joinList(items: string[], lang: Lang): string {
  if (items.length <= 1) return items.join("");
  const last = items[items.length - 1];
  return `${items.slice(0, -1).join(", ")} ${lang === "en" ? "and" : "y"} ${last}`;
}

/** "4 schools, 2 universities or institutes and 1 market" (only the kinds present, in this order). */
export function placeList(counts: PlaceCounts, lang: Lang): string {
  const items: string[] = [];
  if (lang === "en") {
    if (counts.schools) items.push(plural(counts.schools, "school", "schools"));
    if (counts.universities) items.push(plural(counts.universities, "university or institute", "universities or institutes"));
    if (counts.health) items.push(plural(counts.health, "health center", "health centers"));
    if (counts.markets) items.push(plural(counts.markets, "market", "markets"));
  } else {
    if (counts.schools) items.push(plural(counts.schools, "colegio", "colegios"));
    if (counts.universities) items.push(plural(counts.universities, "universidad o instituto", "universidades o institutos"));
    if (counts.health) items.push(plural(counts.health, "centro de salud", "centros de salud"));
    if (counts.markets) items.push(plural(counts.markets, "mercado", "mercados"));
  }
  return joinList(items, lang);
}

export interface ZoneFacts {
  /** Highest normalized mosquito value over the current week and the next 2. */
  mosquito: number;
  level: Level;
  peakDate: string | null;
  today: string;
  deepestCmToday: number;
  deepestCmNext7: number;
  daysInARow: number;
  exposed: ExposedPlace[];
  recentReports: number;
  containerWeight: number;
}

const MOSQUITO_REASON_AT = 0.15;
const WATER_REASON_CM = 10;
const DAYS_REASON = 3;

/** Reasons, each when its threshold is met. */
export function buildReasons(f: ZoneFacts): Bilingual[] {
  const reasons: Bilingual[] = [];
  if (f.mosquito >= MOSQUITO_REASON_AT) {
    const peak = f.peakDate;
    const levelEn = f.level === "high" ? "many" : "quite a few";
    const levelEs = f.level === "high" ? "muchos" : "bastantes";
    reasons.push({
      es: `Nacerán ${levelEs} zancudos (nivel ${f.level === "high" ? "alto" : "medio"})${peak ? `, con pico hacia el ${shortDate(peak, "es")}` : ""}`,
      en: `${levelEn[0].toUpperCase()}${levelEn.slice(1)} mosquitoes will hatch (${f.level} level)${peak ? `, peaking around ${shortDate(peak, "en")}` : ""}`,
    });
  }
  if (f.deepestCmToday >= WATER_REASON_CM) {
    reasons.push({
      es: `Hay agua en la calle hoy: hasta ${Math.round(f.deepestCmToday)} cm`,
      en: `Water in the street today: up to ${Math.round(f.deepestCmToday)} cm`,
    });
  } else if (f.deepestCmNext7 >= WATER_REASON_CM) {
    reasons.push({
      es: `Habrá agua en la calle esta semana: hasta ${Math.round(f.deepestCmNext7)} cm`,
      en: `Water in the street this week: up to ${Math.round(f.deepestCmNext7)} cm`,
    });
  }
  if (f.daysInARow >= DAYS_REASON) {
    reasons.push({
      es: `El agua lleva ${f.daysInARow} días seguidos`,
      en: `Water has stood for ${f.daysInARow} days in a row`,
    });
  }
  if (f.exposed.length > 0) {
    const counts = countPlaces(f.exposed);
    reasons.push({
      es: `Lugares con mucha gente expuestos: ${placeList(counts, "es")}`,
      en: `Places with many people exposed: ${placeList(counts, "en")}`,
    });
  }
  if (f.recentReports > 0) {
    reasons.push({
      es: `${plural(f.recentReports, "reporte reciente", "reportes recientes")} de agua o recipientes`,
      en: `${plural(f.recentReports, "recent report", "recent reports")} of water or containers`,
    });
  }
  if (f.containerWeight > 0) {
    reasons.push({
      es: "Se reportaron recipientes con agua en los últimos 7 días",
      en: "Containers with water were reported in the last 7 days",
    });
  }
  return reasons;
}

/** The first action that applies. Deadline for fumigation is the zone's peak minus 3 days (today + 7 when the peak is missing). */
export function buildAction(f: ZoneFacts): Bilingual {
  if (f.mosquito >= MOSQUITO_REASON_AT) {
    const deadline = f.peakDate ? shiftDays(f.peakDate, -3) : shiftDays(f.today, 7);
    const now = deadline <= f.today;
    const warnEn = f.exposed.length > 0 ? `; warn ${placeList(countPlaces(f.exposed), "en")}` : "";
    const warnEs = f.exposed.length > 0 ? `; avisar a ${placeList(countPlaces(f.exposed), "es")}` : "";
    return {
      es: `Eliminar criaderos y fumigar ${now ? "ya" : `antes del ${shortDate(deadline, "es")}`}${warnEs}`,
      en: `Remove breeding sites and fumigate ${now ? "now" : `before ${shortDate(deadline, "en")}`}${warnEn}`,
    };
  }
  if (f.deepestCmNext7 >= WATER_REASON_CM || f.daysInARow >= DAYS_REASON) {
    return {
      es: "Drenar o bombear: el agua estancada empieza a criar zancudos en unos 7 días",
      en: "Drain or pump: standing water starts breeding mosquitoes in about 7 days",
    };
  }
  if (f.recentReports > 0) return { es: "Verificar los reportes", en: "Verify the reports" };
  return { es: "Vigilar", en: "Monitor" };
}

function shiftDays(date: string, n: number): string {
  const ms = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) + n * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}
