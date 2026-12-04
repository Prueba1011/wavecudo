// Data the browser scenarios of spec 6 start from: a second modeled block (b1_0, east of the main one) and news candidates.
import fs from "node:fs";
import path from "node:path";

const BLOCK_1_0 = { north: -5.168055555555555, south: -5.205555555555556, west: -80.61638888888889, east: -80.57888888888888 };

export const NEWS_FIXTURES = [
  {
    id: "aaaaaaaaaaaa",
    status: "pending",
    foundAt: "2026-12-03T12:00:00.000Z",
    sourceUrl: "https://news.example/clean",
    title: "Aniego en la avenida Grau",
    place: "Av. Grau con Ca. Libertad",
    district: "Piura",
    type: "water",
    date: "2026-12-02",
    depthCm: 12,
    quote: "La avenida Grau con calle Libertad amaneció con agua empozada",
    lat: -5.1965,
    lon: -80.6285,
    locatedAs: "crossing",
    marks: [],
    reportId: null,
    decidedAt: null,
  },
  {
    id: "bbbbbbbbbbbb",
    status: "pending",
    foundAt: "2026-12-03T12:00:01.000Z",
    sourceUrl: "https://news.example/marks",
    title: "Lluvia en Piura deja aniegos",
    place: "Calle Inventada",
    district: "Piura",
    type: "water",
    date: "2026-12-02",
    depthCm: null,
    quote: "agua en la calle Inventada",
    lat: null,
    lon: null,
    locatedAs: null,
    marks: [
      { code: "not_in_text", es: "El lugar no aparece en el texto de la nota", en: "The place is not in the story text" },
      { code: "not_on_map", es: "No existe con ese nombre en OpenStreetMap: ubíquelo a mano si lo conoce", en: "Not on OpenStreetMap under that name: place it by hand if you know it" },
    ],
    reportId: null,
    decidedAt: null,
  },
  {
    id: "cccccccccccc",
    status: "pending",
    foundAt: "2026-12-03T12:00:02.000Z",
    sourceUrl: "https://news.example/marks",
    title: "Lluvia en Piura deja aniegos",
    place: "centro de Piura",
    district: "Piura",
    type: "water",
    date: "2026-12-02",
    depthCm: null,
    quote: "El centro de Piura amaneció con charcos",
    lat: null,
    lon: null,
    locatedAs: null,
    marks: [{ code: "vague", es: "Demasiado general: no dice qué calle o urbanización", en: "Too vague: does not say which street or neighborhood" }],
    reportId: null,
    decidedAt: null,
  },
];

export function seedBlocksAndNews(dataDir: string): void {
  const main = JSON.parse(fs.readFileSync(path.join(dataDir, "summary-b0_0.json"), "utf8"));
  const east = { ...main, area: { ...main.area, id: "b1_0", name: { es: "Castilla · Miraflores", en: "Castilla · Miraflores" }, ...BLOCK_1_0, isMainBlock: false }, replay2023: null };
  fs.writeFileSync(path.join(dataDir, "summary-b1_0.json"), JSON.stringify(east));
  const terrain = JSON.parse(fs.readFileSync(path.join("assets", "data", "relieve-fabdem.json"), "utf8"));
  fs.writeFileSync(path.join(dataDir, "terrain-b1_0.json"), JSON.stringify({ ...terrain, norte: BLOCK_1_0.north, sur: BLOCK_1_0.south, oeste: BLOCK_1_0.west, este: BLOCK_1_0.east }));
  fs.writeFileSync(
    path.join(dataDir, "areas.json"),
    JSON.stringify({
      areas: [
        {
          id: "b1_0",
          name: { es: "Castilla · Miraflores", en: "Castilla · Miraflores" },
          status: "modeled",
          bounds: BLOCK_1_0,
          requestedAt: "2026-12-03T10:00:00.000Z",
          modeledAt: "2026-12-03T10:01:00.000Z",
          error: null,
        },
      ],
    }),
  );
  fs.writeFileSync(path.join(dataDir, "news-candidates.json"), JSON.stringify({ candidates: NEWS_FIXTURES }));
  fs.writeFileSync(path.join(dataDir, "credits.json"), JSON.stringify({ month: "2026-12", used: 100, calls: 20 }));
}
