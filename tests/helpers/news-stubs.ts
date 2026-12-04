// Local stubs for the news search: a Firecrawl v2 server with scripted articles that records every call, and a Nominatim server
// that knows a few places. The server under test reaches them through FIRECRAWL_API_URL and NOMINATIM_URL.
import http from "node:http";

export interface StubArticle {
  url: string;
  title: string;
  summary: string;
  markdown: string;
  places: { lugar: string; distrito: string; estado?: string; profundidad_cm?: number | null; fecha?: string | null; cita: string }[];
  /** The scrape answers 500 for this article. */
  failRead?: boolean;
  /** creditsUsed the scrape reports; undefined leaves it out. */
  readCredits?: number;
  /** The scrape answers after this many milliseconds. */
  delayMs?: number;
}

export interface FirecrawlStub {
  url: string;
  /** Articles each search returns, in order of the queries (the same list for every query by default). */
  results: StubArticle[];
  /** creditsUsed the searches report; undefined leaves it out. */
  searchCredits?: number;
  calls: { path: string; body: Record<string, unknown>; auth: string | null }[];
  stop: () => Promise<void>;
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let text = "";
    req.on("data", (c) => (text += String(c)));
    req.on("end", () => resolve(text));
  });
}

async function listen(server: http.Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}

export async function startFirecrawlStub(): Promise<FirecrawlStub> {
  const stub = { results: [] as StubArticle[], searchCredits: undefined as number | undefined, calls: [] as FirecrawlStub["calls"] };
  const server = http.createServer(async (req, res) => {
    const body = JSON.parse((await readBody(req)) || "{}") as Record<string, unknown>;
    stub.calls.push({ path: req.url ?? "", body, auth: req.headers.authorization ?? null });
    res.setHeader("content-type", "application/json");
    if (req.url === "/v2/search") {
      const news = stub.results.map((a) => ({ url: a.url, title: a.title, snippet: a.summary }));
      res.end(JSON.stringify({ success: true, data: { news, web: [] }, ...(stub.searchCredits !== undefined ? { creditsUsed: stub.searchCredits } : {}) }));
      return;
    }
    if (req.url === "/v2/scrape") {
      const article = stub.results.find((a) => a.url === body.url);
      if (article?.delayMs) await new Promise((r) => setTimeout(r, article.delayMs));
      if (!article || article.failRead) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false }));
        return;
      }
      res.end(
        JSON.stringify({
          success: true,
          data: { markdown: article.markdown, json: { fecha_publicacion: "2026-12-02", lugares: article.places }, metadata: {} },
          ...(article.readCredits !== undefined ? { creditsUsed: article.readCredits } : {}),
        }),
      );
      return;
    }
    res.statusCode = 404;
    res.end("{}");
  });
  const url = await listen(server);
  return Object.assign(stub, { url, stop: () => new Promise<void>((r) => server.close(() => r())) });
}

/** Points inside the main block that the bounded search finds, by a word of the query. */
export const KNOWN_INSIDE: Record<string, { lat: number; lon: number; name: string }> = {
  grau: { lat: -5.1965, lon: -80.6285, name: "Avenida Grau, Piura, Piura, Perú" },
  arequipa: { lat: -5.1975, lon: -80.6295, name: "Jirón Arequipa, Piura, Piura, Perú" },
  "sanchez cerro": { lat: -5.1905, lon: -80.6355, name: "Avenida Sánchez Cerro, Piura, Piura, Perú" },
  "plaza de armas": { lat: -5.19712, lon: -80.62662, name: "Plaza de Armas, Piura, Piura, Perú" },
};
/** Places the unbounded search finds outside the block. */
export const KNOWN_OUTSIDE: Record<string, { lat: number; lon: number; name: string }> = {
  "santa rosa": { lat: -5.18, lon: -80.69, name: "Santa Rosa, Veintiséis de Octubre, Piura, Piura, Perú" },
  "lima norte": { lat: -6.77, lon: -79.84, name: "Calle Lima Norte, Chiclayo, Chiclayo, Lambayeque, Perú" },
};

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export async function startNominatimNewsStub(): Promise<{ url: string; queries: string[]; stop: () => Promise<void> }> {
  const queries: string[] = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://stub");
    res.setHeader("content-type", "application/json");
    if (u.pathname === "/reverse") {
      res.end(JSON.stringify({ address: { city: "Veintiséis de Octubre", suburb: "Ciudad de Dios" } }));
      return;
    }
    const q = plain(u.searchParams.get("q") ?? "");
    queries.push(q);
    const table = u.searchParams.get("bounded") === "1" ? KNOWN_INSIDE : KNOWN_OUTSIDE;
    const hit = Object.entries(table).find(([word]) => q.includes(word));
    res.end(JSON.stringify(hit ? [{ lat: String(hit[1].lat), lon: String(hit[1].lon), display_name: hit[1].name }] : []));
  });
  const p = listen(server);
  return p.then((url) => ({ url, queries, stop: () => new Promise<void>((r) => server.close(() => r())) }));
}

/** The fixtures: one clean article and one article per mark. */
export function fixtures(reportedUrl: string): StubArticle[] {
  const piura = "Piura inundación: calles con agua empozada";
  return [
    {
      url: "https://news.example/clean",
      title: piura,
      summary: "Aniego en la avenida Grau",
      markdown: "La avenida Grau con calle Libertad amaneció con agua empozada hasta los tobillos tras la lluvia de anoche.",
      places: [{ lugar: "Av. Grau con Ca. Libertad", distrito: "Piura", profundidad_cm: 12, cita: "La avenida Grau con calle Libertad amaneció con agua empozada" }],
    },
    {
      url: "https://news.example/marks",
      title: "Lluvia en Piura deja aniegos en varios sectores",
      summary: "Agua en Castilla y Veintiséis de Octubre",
      markdown: [
        "En Tambogrande también hubo aniegos.",
        "El centro de Piura amaneció con charcos.",
        "El jirón Arequipa tenía agua empozada después de la lluvia de la madrugada en el cercado.",
        "La urbanización Santa Rosa reporta agua en las veredas.",
        "La calle Lima Norte también.",
        "Más videos",
        "Lo más visto",
        "Publicidad",
        "05:29",
        "Avenida Sánchez Cerro bajo el agua por lluvia torrencial",
      ].join("\n"),
      places: [
        { lugar: "Tambogrande", distrito: "Piura", cita: "En Tambogrande también hubo aniegos" },
        { lugar: "centro de Piura", distrito: "Piura", cita: "El centro de Piura amaneció con charcos" },
        { lugar: "Calle Inventada", distrito: "Piura", cita: "agua en la calle Inventada" },
        { lugar: "Jr. Arequipa", distrito: "Piura", cita: "El jirón Arequipa estaba totalmente seco y sin problemas según los vecinos del barrio" },
        { lugar: "Av. Sánchez Cerro", distrito: "Piura", cita: "Avenida Sánchez Cerro bajo el agua por lluvia torrencial" },
        { lugar: "Urb. Santa Rosa", distrito: "Piura", cita: "La urbanización Santa Rosa reporta agua en las veredas" },
        { lugar: "Calle Lima Norte", distrito: "Piura", cita: "La calle Lima Norte también" },
        { lugar: "Calle Sullana", distrito: "otro", cita: "dropped: district otro" },
      ],
    },
    {
      url: reportedUrl,
      title: "Piura soporta lluvia torrencial y calles se inundan",
      summary: "Agua en la Plaza de Armas de Piura",
      markdown: "La Plaza de Armas quedó inundada durante la noche.",
      places: [{ lugar: "Plaza de Armas", distrito: "Piura", cita: "La Plaza de Armas quedó inundada durante la noche" }],
    },
  ];
}
