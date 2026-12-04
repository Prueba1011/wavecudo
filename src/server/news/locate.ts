// Finds a news place with Nominatim, bounded to the main block: abbreviations written in full, a crossing first and then its
// first street, and a result in another district rejected. Every call goes through the 1-per-second queue.
import { nominatimUrl } from "../env";
import { nominatimQueue } from "../nominatim";
import { blockBounds } from "../../model/blocks";
import { plain } from "./extract";

const ABBREVIATIONS: [RegExp, string][] = [
  [/\bAv\.?(?=\s)/gi, "Avenida"],
  [/\bJr\.?(?=\s)/gi, "Jirón"],
  [/\bCa\.?(?=\s)/gi, "Calle"],
  [/\bUrb\.?(?=\s)/gi, "Urbanización"],
  [/\bAA\.\s?HH\.?(?=\s|$)/gi, "Asentamiento Humano"],
];

/** "Av. Grau" → "Avenida Grau". Applying it twice gives the same text. */
export function expandAbbreviations(place: string): string {
  let out = place;
  for (const [pattern, full] of ABBREVIATIONS) out = out.replace(pattern, full);
  return out;
}

const CROSSING = /\s+(?:con|y|esquina con|cruce con|entre)\s+|\//i;
const DISTRICTS = ["Piura", "Castilla", "Veintiséis de Octubre"];

interface Hit {
  lat: string;
  lon: string;
  display_name?: string;
}

export interface Located {
  lat: number;
  lon: number;
  locatedAs: "crossing" | "first street" | "street or place";
}

/** True when a result's name agrees with the district the article gives (streets repeat in Piura and Castilla). */
function sameDistrict(hit: Hit, district: string | null): boolean {
  const name = plain(hit.display_name ?? "");
  if (!district || district === "Piura") {
    return !DISTRICTS.filter((d) => d !== "Piura").some((d) => name.includes(plain(d)));
  }
  return name.includes(plain(district));
}

export async function locate(place: string, district: string | null): Promise<Located | null> {
  const base = nominatimUrl();
  if (!base) return null;
  const full = expandAbbreviations(place);
  const parts = full.split(CROSSING).map((p) => p.trim()).filter(Boolean);
  const tries: { q: string; as: Located["locatedAs"] }[] = [{ q: full, as: parts.length > 1 ? "crossing" : "street or place" }];
  if (parts.length > 1) tries.push({ q: parts[0], as: "first street" });
  const b = blockBounds(0, 0);
  for (const t of tries) {
    const params = new URLSearchParams({
      q: `${t.q}, ${district ?? "Piura"}, Piura, Peru`,
      format: "jsonv2",
      limit: "5",
      bounded: "1",
      viewbox: `${b.west},${b.north},${b.east},${b.south}`,
      "accept-language": "es",
    });
    const hits = (await nominatimQueue<Hit[]>(`${base}/search?${params}`)) ?? [];
    const good = hits.find((h) => sameDistrict(h, district));
    if (good) return { lat: Math.round(Number(good.lat) * 1e6) / 1e6, lon: Math.round(Number(good.lon) * 1e6) / 1e6, locatedAs: t.as };
  }
  return null;
}

/** Where an unlocated place is, searching all of Peru: in Piura outside the block, only in another city, or nowhere. */
export async function whereElse(place: string, district: string | null): Promise<{ lat: number; lon: number; name: string } | null> {
  const base = nominatimUrl();
  if (!base) return null;
  for (const q of [`${expandAbbreviations(place)}, ${district ?? "Piura"}, Piura, Peru`, expandAbbreviations(place)]) {
    const params = new URLSearchParams({ q, format: "jsonv2", limit: "3", countrycodes: "pe", "accept-language": "es" });
    const hits = (await nominatimQueue<Hit[]>(`${base}/search?${params}`)) ?? [];
    if (hits.length > 0) return { lat: Number(hits[0].lat), lon: Number(hits[0].lon), name: hits[0].display_name ?? "" };
  }
  return null;
}
