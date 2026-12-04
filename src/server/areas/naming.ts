// Names a requested block from its center with Nominatim reverse geocoding (zoom 14): "<city or district> · <neighborhood>".
// Offline, or when Nominatim gives nothing, the block keeps "Bloque <id>" / "Block <id>".
import { nominatimUrl } from "../env";
import { nominatimQueue } from "../nominatim";
import type { BlockBounds } from "../../model/blocks";
import type { Bilingual } from "../../model/types";

interface ReverseAnswer {
  address?: Record<string, string | undefined>;
}

export async function blockName(bounds: BlockBounds): Promise<Bilingual | null> {
  const base = nominatimUrl();
  if (!base) return null;
  const params = new URLSearchParams({
    format: "jsonv2",
    lat: String((bounds.north + bounds.south) / 2),
    lon: String((bounds.west + bounds.east) / 2),
    zoom: "14",
    "accept-language": "es",
  });
  const answer = await nominatimQueue<ReverseAnswer>(`${base}/reverse?${params}`);
  const a = answer?.address;
  if (!a) return null;
  const city = a.city ?? a.town ?? a.village ?? a.county;
  const neighborhood = a.suburb ?? a.neighbourhood ?? a.quarter ?? a.hamlet ?? a.city_district;
  const parts = [city, neighborhood].filter((p): p is string => Boolean(p));
  if (parts.length === 0) return null;
  const name = [...new Set(parts)].join(" · ");
  return { es: name, en: name };
}
