// Warning marks for the team (BRIEF.md section 9). They inform; the team decides. Each mark has a code and both languages.
import { blockBounds } from "../../model/blocks";
import { distanceMeters } from "../../model/terrain";
import type { Report } from "../../model/types";
import type { Candidate, Mark } from "./candidates";
import { plain } from "./extract";
import { whereElse } from "./locate";

const OTHER_TOWNS =
  /tambo ?grande|sullana|catacaos|cura mori|la arena|la union|chulucanas|talara|paita|sechura|morropon|ayabaca|huancabamba|las lomas|bellavista|marcavelica|ignacio escudero|el tallan/i;
const VAGUE =
  /^(?:el |la |las |los )?(?:centro|zona centro|zona baja|principales calles|varias calles|calles|avenidas|la ciudad|centro de (?:la ciudad|piura|castilla))$/i;
const GENERIC = new Set([
  "avenida", "av", "calle", "jiron", "jr", "urbanizacion", "urb", "asentamiento", "humano", "aa", "hh", "zona", "sector", "centro", "del",
  "las", "los", "con", "piura", "castilla", "pasaje", "prolongacion", "etapa", "primera", "segunda", "tercera", "cruce", "esquina", "entre",
  "cuadra", "altura", "calles", "avenidas", "cuencas", "ciegas", "ciudad", "sectores", "varias", "principales", "veintiseis", "octubre",
  "distrito", "barrios", "zonas",
]);
const VIDEO_LINE = /^\s*\d{1,2}:\d{2}\s*\\?\s*$|\bvideo\b|ver video|youtube\.com|youtu\.be/i;

export const words = (text: string): string[] => plain(text).toLowerCase().match(/[a-z0-9]+/g) ?? [];
const keyWords = (place: string): string[] => words(place).filter((w) => !GENERIC.has(w) && w.length >= 3);
const pairsOf = (text: string): string[] => {
  const w = words(text);
  return w.slice(1).map((b, i) => `${w[i]} ${b}`);
};

/** "Quote not literal": at least 3 consecutive word pairs, and fewer than 60 % of them in the text. */
export function quoteNotLiteral(quote: string, pageText: string): boolean {
  const pairs = pairsOf(quote);
  if (pairs.length < 3) return false;
  const text = ` ${words(pageText).join(" ")} `;
  const found = pairs.filter((p) => text.includes(` ${p} `)).length;
  return found / pairs.length < 0.6;
}

function fromVideo(quote: string, pageText: string): boolean {
  const pairs = pairsOf(quote);
  if (pairs.length === 0) return false;
  const lines = pageText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = ` ${words(lines[i]).join(" ")} `;
    const share = pairs.filter((p) => line.includes(` ${p} `)).length / pairs.length;
    if (share < 0.6) continue;
    const near = [...lines.slice(Math.max(0, i - 3), i), lines[i], ...lines.slice(i + 1, i + 4)];
    if (near.some((l) => VIDEO_LINE.test(l))) return true;
  }
  return false;
}

function alreadyReported(c: Candidate, reports: Report[]): boolean {
  const place = plain(c.place).toLowerCase().trim();
  return reports.some((r) => {
    if (r.sourceUrl !== c.sourceUrl) return false;
    if (c.lat !== null && c.lon !== null && distanceMeters(r.lat, r.lon, c.lat, c.lon) < 300) return true;
    return place.length > 0 && plain(r.note.split(":")[0] ?? "").toLowerCase().trim() === place;
  });
}

const DIRECTIONS = { north: ["norte", "north"], south: ["sur", "south"], east: ["este", "east"], west: ["oeste", "west"] } as const;

/** The marks of one candidate. `pageText` is the article's markdown (kept only while checking). */
export async function marksFor(c: Candidate, pageText: string, reports: Report[]): Promise<Mark[]> {
  const marks: Mark[] = [];
  if (alreadyReported(c, reports)) {
    marks.push({ code: "already_reported", es: "Ya está en los reportes (misma nota y mismo lugar)", en: "Already in the reports (same story, same place)" });
  }
  const place = plain(c.place).toLowerCase().trim();
  if (OTHER_TOWNS.test(place) || (c.district && OTHER_TOWNS.test(plain(c.district)))) {
    marks.push({
      code: "other_district",
      es: "Nombra otro distrito o pueblo, fuera de Piura, Castilla y Veintiséis de Octubre",
      en: "Names another district or town, outside Piura, Castilla and Veintiséis de Octubre",
    });
  }
  if (VAGUE.test(place) || keyWords(c.place).length === 0) {
    marks.push({ code: "vague", es: "Demasiado general: no dice qué calle o urbanización", en: "Too vague: does not say which street or neighborhood" });
  }
  if (pageText) {
    const text = ` ${words(pageText).join(" ")} `;
    const keys = keyWords(c.place);
    if (keys.length > 0 && !keys.some((w) => text.includes(` ${w} `))) {
      marks.push({
        code: "not_in_text",
        es: "El lugar no aparece en el texto de la nota (pudo salir de un video o de un enlace al costado)",
        en: "The place is not in the story text (it may come from a video or a side link)",
      });
    }
    if (quoteNotLiteral(c.quote, pageText)) {
      marks.push({ code: "quote_not_literal", es: "La cita no está así en la nota: revise el texto original", en: "The quote is not worded like this in the story: check the original" });
    }
    if (fromVideo(c.quote, pageText)) {
      marks.push({
        code: "from_video",
        es: "Sale del título de un video de la página, no del texto: puede ser de otra fecha",
        en: "It comes from a video title on the page, not the text: it may be from another date",
      });
    }
  }
  // where an unlocated place is: only when it is not already marked as another district or vague
  if (c.lat === null && !marks.some((m) => m.code === "other_district" || m.code === "vague")) {
    marks.push(await locationMark(c));
  }
  return marks;
}

async function locationMark(c: Candidate): Promise<Mark> {
  const found = await whereElse(c.place, c.district);
  if (!found) {
    return { code: "not_on_map", es: "No existe con ese nombre en OpenStreetMap: ubíquelo a mano si lo conoce", en: "Not on OpenStreetMap under that name: place it by hand if you know it" };
  }
  const b = blockBounds(0, 0);
  const inPiura = /,\s*Piura\b/.test(found.name);
  if (inPiura) {
    const nearLat = Math.min(Math.max(found.lat, b.south), b.north);
    const nearLon = Math.min(Math.max(found.lon, b.west), b.east);
    const km = Math.round(distanceMeters(found.lat, found.lon, nearLat, nearLon) / 100) / 10;
    const cLat = (b.north + b.south) / 2;
    const cLon = (b.west + b.east) / 2;
    const dir =
      Math.abs(found.lat - cLat) > Math.abs(found.lon - cLon) ? (found.lat > cLat ? DIRECTIONS.north : DIRECTIONS.south) : found.lon > cLon ? DIRECTIONS.east : DIRECTIONS.west;
    return {
      code: "outside_area",
      es: `Existe en Piura pero queda fuera del área del modelo (~${String(km).replace(".", ",")} km al ${dir[0]})`,
      en: `Exists in Piura but lies outside the model area (~${km} km ${dir[1]})`,
    };
  }
  const parts = found.name.split(",").map((p) => p.trim());
  const city = (parts.length >= 4 ? parts[parts.length - 4] : parts[0] ?? "").slice(0, 40);
  return {
    code: "other_city",
    es: `En el mapa solo existe en otra ciudad (${city}): puede ser un error de la nota o de la extracción`,
    en: `On the map it only exists in another city (${city}): it may be an error in the story or the extraction`,
  };
}
