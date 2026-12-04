// The news search through the real server, with Firecrawl and Nominatim stubbed: candidates and marks, seen URLs, credits and the cap,
// the team's review, team-only routes, private files, and the properties of spec 6 that concern the news.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { seedDataDir } from "./helpers/baseline";
import { fixtures, startFirecrawlStub, startNominatimNewsStub, type FirecrawlStub, type StubArticle } from "./helpers/news-stubs";
import { ensureBuild, startServer, type TestServer } from "./helpers/server";

const TEAM = { "x-team-key": "test-team-key", "x-forwarded-for": "203.0.113.50" };
const REPORTED_URL =
  "https://www.exitosanoticias.pe/exitosa-peru/piura-soporta-lluvia-torrencial-calles-inundan-senamhi-mantiene-alerta-precipitaciones-n189086";

interface Candidate {
  id: string;
  status: string;
  place: string;
  sourceUrl: string;
  lat: number | null;
  lon: number | null;
  locatedAs: string | null;
  marks: { code: string; es: string; en: string }[];
}
interface View {
  running: boolean;
  searchOn: boolean;
  candidates: Candidate[];
  waiting: number;
  credits: { used: number; cap: number; remaining: number };
  maxRunCredits: number;
  lastSearch: { ok: boolean; error: string | null; articlesRead: number } | null;
}

let firecrawl: FirecrawlStub;
let nominatim: Awaited<ReturnType<typeof startNominatimNewsStub>>;
let server: TestServer;
let dataDir: string;

async function news(s = server): Promise<View> {
  return (await (await fetch(`${s.url}/api/news`, { headers: TEAM })).json()) as View;
}

/** Starts a search and waits until it ends. */
async function searchAndWait(period = "qdr:d", s = server): Promise<View> {
  const started = await fetch(`${s.url}/api/news/search`, { method: "POST", headers: { ...TEAM, "content-type": "application/json" }, body: JSON.stringify({ period }) });
  expect(started.status).toBe(202);
  for (let i = 0; i < 300; i++) {
    const v = await news(s);
    if (!v.running) return v;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("the search did not end");
}

async function reviewCall(body: Record<string, unknown>, s = server): Promise<Response> {
  return fetch(`${s.url}/api/news/review`, { method: "POST", headers: { ...TEAM, "content-type": "application/json" }, body: JSON.stringify(body) });
}

async function reportsFrom(url: string, s = server): Promise<{ id: string; origin: string; source_url: string; approx_depth: boolean; depth_cm: number | null }[]> {
  const all = (await (await fetch(`${s.url}/api/reports`)).json()) as { reports: { id: string; origin: string; source_url: string; approx_depth: boolean; depth_cm: number | null }[] };
  return all.reports.filter((r) => r.source_url === url);
}

const scrapes = () => firecrawl.calls.filter((c) => c.path === "/v2/scrape").map((c) => String(c.body.url));
const searches = () => firecrawl.calls.filter((c) => c.path === "/v2/search");
const byPlace = (v: View, place: string) => v.candidates.find((c) => c.place === place)!;
const codes = (c: Candidate) => c.marks.map((m) => m.code);

beforeAll(async () => {
  ensureBuild();
  firecrawl = await startFirecrawlStub();
  nominatim = await startNominatimNewsStub();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wavecudo-news-"));
  seedDataDir(inject("baselineDir"), dataDir);
  server = await startServer({
    dataDir,
    env: { FIRECRAWL_API_KEY: "test-firecrawl-key", FIRECRAWL_API_URL: firecrawl.url, NOMINATIM_URL: nominatim.url, FIRECRAWL_MONTHLY_CAP: "900" },
  });
});

afterAll(async () => {
  await server?.stop();
  await firecrawl?.stop();
  await nominatim?.stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("news search with the stubs", () => {
  it("is for the team only, and keeps the candidate and credit files private", async () => {
    const outside = { "x-forwarded-for": "203.0.113.9" };
    expect((await fetch(`${server.url}/api/news`, { headers: outside })).status).toBe(401);
    expect((await fetch(`${server.url}/api/news`, { headers: { ...outside, "x-team-key": "wrong" } })).status).toBe(403);
    expect((await fetch(`${server.url}/api/news/search`, { method: "POST", headers: outside })).status).toBe(401);
    expect((await fetch(`${server.url}/api/news/review`, { method: "POST", headers: outside, body: "{}" })).status).toBe(401);
    for (const name of ["news-candidates.json", "news-seen.json", "credits.json", "news-state.json"]) {
      expect((await fetch(`${server.url}/data/files/${name}`)).status).toBe(404);
    }
  });

  it("a search makes candidates with the right marks and counts the credits", async () => {
    firecrawl.results = fixtures(REPORTED_URL);
    const v = await searchAndWait();
    expect(searches()).toHaveLength(3);
    for (const s of searches()) {
      expect(s.body).toMatchObject({ sources: ["news"], limit: 10, tbs: "qdr:d", country: "PE", location: "Piura,Piura,Peru" });
      expect(s.auth).toBe("Bearer test-firecrawl-key");
    }
    expect(scrapes()).toHaveLength(3);
    // the key never reaches the team's page
    expect(JSON.stringify(v)).not.toContain("test-firecrawl-key");

    const clean = byPlace(v, "Av. Grau con Ca. Libertad");
    expect(clean.marks).toEqual([]);
    expect(clean.lat).not.toBeNull();
    expect(codes(byPlace(v, "Tambogrande"))).toEqual(["other_district"]);
    expect(codes(byPlace(v, "centro de Piura"))).toEqual(["vague"]);
    expect(codes(byPlace(v, "Calle Inventada"))).toEqual(expect.arrayContaining(["not_in_text", "not_on_map"]));
    expect(codes(byPlace(v, "Jr. Arequipa"))).toContain("quote_not_literal");
    expect(codes(byPlace(v, "Av. Sánchez Cerro"))).toContain("from_video");
    expect(codes(byPlace(v, "Urb. Santa Rosa"))).toContain("outside_area");
    expect(byPlace(v, "Urb. Santa Rosa").marks.find((m) => m.code === "outside_area")!.en).toMatch(/~[\d.]+ km (north|south|east|west)/);
    expect(codes(byPlace(v, "Calle Lima Norte"))).toContain("other_city");
    expect(codes(byPlace(v, "Plaza de Armas"))).toContain("already_reported");
    expect(v.candidates.some((c) => c.place === "Calle Sullana")).toBe(false);
    for (const c of v.candidates) for (const m of c.marks) expect(m.es && m.en).toBeTruthy();

    // 3 searches estimated at 2 each, 3 reads estimated at 5 each
    expect(v.credits.used).toBe(21);
    expect(v.maxRunCredits).toBe(26);
  });

  it("does not read a seen article again, and marks a failed read as seen", async () => {
    const before = scrapes().length;
    await searchAndWait("qdr:w");
    expect(scrapes().length).toBe(before);
    expect(searches().at(-1)!.body.tbs).toBe("qdr:w");

    firecrawl.results = [
      ...fixtures(REPORTED_URL),
      { url: "https://news.example/broken", title: "Inundación en Piura", summary: "agua", markdown: "", places: [], failRead: true },
    ];
    await searchAndWait();
    expect(scrapes().filter((u) => u === "https://news.example/broken")).toHaveLength(1);
    await searchAndWait();
    expect(scrapes().filter((u) => u === "https://news.example/broken")).toHaveLength(1);
  });

  it("approve makes a noticia report, a repeated approval is refused, undo removes it, and a point outside the block is refused", async () => {
    const v = await news();
    const clean = byPlace(v, "Av. Grau con Ca. Libertad");
    const ok = await reviewCall({ id: clean.id, action: "approve" });
    expect(ok.status).toBe(200);
    const made = await reportsFrom("https://news.example/clean");
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ origin: "noticia", depth_cm: 12, approx_depth: false });
    expect((await reviewCall({ id: clean.id, action: "approve" })).status).toBe(409);
    expect((await reviewCall({ id: clean.id, action: "undo" })).status).toBe(200);
    expect(await reportsFrom("https://news.example/clean")).toHaveLength(0);

    // an unlocated one is approved at a point the team gives, inside the block; 30 cm approximate when the article gives no depth
    const unlocated = byPlace(v, "Calle Inventada");
    expect((await reviewCall({ id: unlocated.id, action: "approve" })).status).toBe(400);
    expect((await reviewCall({ id: unlocated.id, action: "approve", lat: -5.25, lon: -80.7 })).status).toBe(400);
    expect((await reviewCall({ id: unlocated.id, action: "approve", lat: -5.19, lon: -80.63 })).status).toBe(200);
    const placed = await reportsFrom("https://news.example/marks");
    expect(placed).toHaveLength(1);
    expect(placed[0]).toMatchObject({ depth_cm: 30, approx_depth: true });
    expect((await reviewCall({ id: unlocated.id, action: "hide" })).status).toBe(200);
    expect(await reportsFrom("https://news.example/marks")).toHaveLength(0);
    expect((await news()).candidates.find((c) => c.id === unlocated.id)!.status).toBe("hidden");
  });
});

describe("news properties", () => {
  it("Property 5: an article is read once", async () => {
    let n = 0;
    await fc.assert(
      fc.asyncProperty(fc.array(fc.boolean(), { minLength: 1, maxLength: 4 }), async (fails) => {
        const articles: StubArticle[] = fails.map((fail) => ({
          url: `https://news.example/p5-${n++}`,
          title: "Aniego en Piura",
          summary: "agua en la calle",
          markdown: "texto",
          places: [],
          failRead: fail,
        }));
        firecrawl.results = articles;
        await searchAndWait();
        await searchAndWait();
        for (const a of articles) expect(scrapes().filter((u) => u === a.url).length).toBe(1);
      }),
      { numRuns: 3 },
    );
  });

  it("Property 7: the article filter keeps exactly the articles that name a district and water", async () => {
    let n = 0;
    const place = fc.constantFrom("Piura", "Castilla", "Veintiséis de Octubre", "Sullana", "Lima", "");
    const water = fc.constantFrom("inundación", "aniego", "agua empozada", "lluvia", "fútbol", "elecciones", "");
    await fc.assert(
      fc.asyncProperty(place, water, async (p, w) => {
        const url = `https://news.example/p7-${n++}`;
        firecrawl.results = [{ url, title: `${p} hoy`, summary: `${w}`, markdown: "", places: [] }];
        await searchAndWait();
        const kept = ["Piura", "Castilla", "Veintiséis de Octubre"].includes(p) && ["inundación", "aniego", "agua empozada", "lluvia"].includes(w);
        expect(scrapes().includes(url)).toBe(kept);
      }),
      { numRuns: 10 },
    );
  });

  it("Property 8: the quote rule (at least 3 pairs, fewer than 60 % in the text)", async () => {
    let n = 0;
    const text = "la avenida grau amanecio con agua empozada hasta los tobillos";
    const pool = text.split(" ").concat(["perro", "gato", "sol", "mesa"]);
    await fc.assert(
      fc.asyncProperty(fc.array(fc.constantFrom(...pool), { minLength: 2, maxLength: 8 }), async (quoteWords) => {
        const url = `https://news.example/p8-${n++}`;
        const quote = quoteWords.join(" ");
        firecrawl.results = [{ url, title: "Piura inundación", summary: "", markdown: text, places: [{ lugar: "Av. Grau", distrito: "Piura", cita: quote }] }];
        const v = await searchAndWait();
        const c = v.candidates.find((x) => x.sourceUrl === url)!;
        const pairs = quoteWords.slice(1).map((b, i) => `${quoteWords[i]} ${b}`);
        const inText = pairs.filter((p) => ` ${text} `.includes(` ${p} `)).length;
        const expected = pairs.length >= 3 && inText / pairs.length < 0.6;
        expect(codes(c).includes("quote_not_literal")).toBe(expected);
      }),
      { numRuns: 10 },
    );
  });

  it("Property 9: location marks go to unlocated candidates only", async () => {
    // locatedAs is set only when Nominatim located the place (a point the team gives later does not set it)
    const v = await news();
    for (const c of v.candidates) {
      if (codes(c).some((x) => ["outside_area", "other_city", "not_on_map"].includes(x))) {
        expect(c.locatedAs).toBeNull();
        expect(codes(c)).not.toContain("other_district");
        expect(codes(c)).not.toContain("vague");
      }
    }
  });

  it("Property 10: abbreviations expand once (the place reaches Nominatim the same way written short or in full)", async () => {
    let n = 0;
    const short = fc.constantFrom("Av.", "Jr.", "Ca.", "Urb.", "AA.HH.");
    const full: Record<string, string> = { "Av.": "Avenida", "Jr.": "Jirón", "Ca.": "Calle", "Urb.": "Urbanización", "AA.HH.": "Asentamiento Humano" };
    await fc.assert(
      fc.asyncProperty(short, fc.constantFrom("Bolognesi", "Loreto", "Tacna"), async (abbr, name) => {
        const url = `https://news.example/p10-${n++}`;
        const quote = `${name} con agua`;
        firecrawl.results = [
          {
            url,
            title: "Piura inundación",
            summary: "",
            markdown: quote,
            places: [
              { lugar: `${abbr} ${name}`, distrito: "Piura", cita: quote },
              { lugar: `${full[abbr]} ${name}`, distrito: "Piura", cita: quote },
            ],
          },
        ];
        const from = nominatim.queries.length;
        await searchAndWait();
        const asked = nominatim.queries.slice(from).filter((q) => q.includes(name.toLowerCase()));
        expect(asked.length).toBeGreaterThanOrEqual(2);
        expect(asked[0]).toBe(asked[asked.length / 2]);
      }),
      { numRuns: 5 },
    );
  });

  it("Property 11: review keeps one report per approved candidate", async () => {
    const v = await news();
    const c = byPlace(v, "Av. Grau con Ca. Libertad");
    await reviewCall({ id: c.id, action: "undo" });
    await fc.assert(
      fc.asyncProperty(fc.array(fc.constantFrom("approve", "hide", "undo"), { minLength: 1, maxLength: 6 }), async (actions) => {
        let status = (await news()).candidates.find((x) => x.id === c.id)!.status;
        for (const action of actions) {
          const r = await reviewCall({ id: c.id, action });
          if (action === "approve" && status === "approved") expect(r.status).toBe(409);
          else {
            expect(r.status).toBe(200);
            status = action === "approve" ? "approved" : action === "hide" ? "hidden" : "pending";
          }
          expect(await reportsFrom("https://news.example/clean")).toHaveLength(status === "approved" ? 1 : 0);
        }
      }),
      { numRuns: 5 },
    );
    await reviewCall({ id: c.id, action: "undo" });
  });

  it("Property 12: decisions survive the merge at the end of a search", async () => {
    const v = await news();
    const target = v.candidates.find((c) => c.status === "pending" && c.lat !== null)!;
    firecrawl.results = [
      { url: "https://news.example/p12", title: "Aniego en Piura", summary: "agua", markdown: "Avenida Grau con agua", places: [{ lugar: "Av. Grau", distrito: "Piura", cita: "Avenida Grau con agua" }], delayMs: 1500 },
    ];
    const started = await fetch(`${server.url}/api/news/search`, { method: "POST", headers: { ...TEAM, "content-type": "application/json" }, body: "{}" });
    expect(started.status).toBe(202);
    expect((await reviewCall({ id: target.id, action: "approve" })).status).toBe(200);
    // a second search asked while one runs also answers 202
    expect((await fetch(`${server.url}/api/news/search`, { method: "POST", headers: TEAM })).status).toBe(202);
    for (let i = 0; i < 300 && (await news()).running; i++) await new Promise((r) => setTimeout(r, 100));
    expect((await news()).candidates.find((c) => c.id === target.id)!.status).toBe("approved");
    await reviewCall({ id: target.id, action: "undo" });
  });

  it("Property 13: marked candidates come last", async () => {
    const list = (await news()).candidates;
    const firstMarked = list.findIndex((c) => c.marks.length > 0);
    if (firstMarked >= 0) expect(list.slice(firstMarked).every((c) => c.marks.length > 0)).toBe(true);
  });
});

describe("credits and the monthly cap", () => {
  let capped: TestServer;
  let capDir: string;

  beforeAll(async () => {
    capDir = fs.mkdtempSync(path.join(os.tmpdir(), "wavecudo-news-cap-"));
    seedDataDir(inject("baselineDir"), capDir);
    capped = await startServer({
      dataDir: capDir,
      env: { FIRECRAWL_API_KEY: "test-firecrawl-key", FIRECRAWL_API_URL: firecrawl.url, NOMINATIM_URL: nominatim.url, FIRECRAWL_MONTHLY_CAP: "40" },
    });
  });

  afterAll(async () => {
    await capped?.stop();
    fs.rmSync(capDir, { recursive: true, force: true });
  });

  it("Property 6: a run reads at most 4, counts creditsUsed or the estimate, and stops at the cap", async () => {
    let n = 0;
    let expected = 0;
    await fc.assert(
      fc.asyncProperty(fc.option(fc.integer({ min: 1, max: 3 }), { nil: undefined }), fc.option(fc.integer({ min: 2, max: 6 }), { nil: undefined }), async (searchCredits, readCredits) => {
        const before = await news(capped);
        if (before.credits.used >= 40) return;
        firecrawl.searchCredits = searchCredits;
        firecrawl.results = Array.from({ length: 6 }, () => ({
          url: `https://news.example/p6-${n++}`,
          title: "Inundación en Piura",
          summary: "agua",
          markdown: "",
          places: [],
          readCredits,
        }));
        const readsBefore = scrapes().length;
        const v = await searchAndWait("qdr:d", capped);
        const reads = scrapes().length - readsBefore;
        expect(reads).toBeLessThanOrEqual(4);
        const perSearch = searchCredits ?? 2;
        const perRead = readCredits ?? 5;
        expected = before.credits.used + 3 * perSearch + reads * perRead;
        expect(v.credits.used).toBeCloseTo(expected, 5);
        // no read started when 5 more credits would pass the cap
        expect(reads).toBe(countReads(before.credits.used + 3 * perSearch, perRead));
      }),
      { numRuns: 4 },
    );
    firecrawl.searchCredits = undefined;
    // at the cap a run does not even search
    for (let i = 0; i < 10 && (await news(capped)).credits.used < 40; i++) await searchAndWait("qdr:d", capped);
    const searchesBefore = searches().length;
    const stopped = await searchAndWait("qdr:d", capped);
    expect(stopped.lastSearch?.ok).toBe(false);
    expect(stopped.lastSearch?.error).toMatch(/tope/);
    expect(searches().length).toBe(searchesBefore);
  });
});

/** Reads a run makes: before each read, the used credits plus 5 must stay within the cap of 40. */
function countReads(used: number, perRead: number): number {
  let reads = 0;
  let u = used;
  while (reads < 4 && u + 5 <= 40) {
    u += perRead;
    reads++;
  }
  return reads;
}
