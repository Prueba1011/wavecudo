// The six MCP tools called as a client would, over HTTP and stdio, on the summary of 3 December 2026, in both languages.
// Nominatim is a local stub.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import type { Summary } from "../src/model/types";
import { seedDataDir } from "./helpers/baseline";
import { httpClient, startNominatimStub, stdioClient, STUB_PLAZA, type McpClient, type Rpc } from "./helpers/mcp";
import { ensureBuild, startServer, type TestServer } from "./helpers/server";

let server: TestServer;
let dataDir: string;
let summary: Summary;
let nominatim: Awaited<ReturnType<typeof startNominatimStub>>;
const clients: Record<"http" | "stdio", McpClient> = {} as never;

const TOOLS = ["zone_forecast", "weekly_priorities", "places_at_risk", "recent_reports", "model_accuracy", "sources"] as const;
const FORECAST_TOOLS = ["zone_forecast", "weekly_priorities", "places_at_risk"] as const;

beforeAll(async () => {
  ensureBuild();
  nominatim = await startNominatimStub();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wavecudo-mcp-tools-"));
  seedDataDir(inject("baselineDir"), dataDir);
  summary = JSON.parse(fs.readFileSync(path.join(dataDir, "summary-b0_0.json"), "utf8")) as Summary;
  server = await startServer({ dataDir, env: { NOMINATIM_URL: nominatim.url } });
  clients.http = httpClient(server.url);
  clients.stdio = stdioClient({ DATA_DIR: dataDir, NOMINATIM_URL: nominatim.url });
});

afterAll(async () => {
  await clients.stdio?.close();
  await server?.stop();
  await nominatim?.stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const data = (r: { structuredContent?: Rpc }): Rpc => r.structuredContent as Rpc;
const zonesByRank = (): Summary["zones"] => [...summary.zones].sort((a, b) => a.priority.rank - b.priority.rank);

/** True when every leaf of a and b has the same key path, and numbers and booleans are equal. */
function sameShapeAndNumbers(a: unknown, b: unknown): boolean {
  if (typeof a === "number" || typeof a === "boolean" || a === null) return a === b;
  if (typeof a === "string") return typeof b === "string";
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => sameShapeAndNumbers(x, b[i]));
  if (typeof a === "object" && a && typeof b === "object" && b) {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    return ka.join() === kb.join() && ka.every((k) => sameShapeAndNumbers((a as Rpc)[k], (b as Rpc)[k]));
  }
  return false;
}

for (const transport of ["http", "stdio"] as const) {
  describe(`the tools over ${transport}`, () => {
    it("zone_forecast gives the documented fields for a zone code, a point, a summary place and a Nominatim place", async () => {
      const c = clients[transport];
      const byCode = data(await c.call("zone_forecast", { zone: "c4" }));
      expect(byCode).toMatchObject({ zone: "C4", date: summary.today, priority: { rank: 1, of: summary.zones.length } });
      expect(Object.keys(byCode.water as Rpc).sort()).toEqual(["daysInARow", "deepestCmNext7Days", "deepestCmToday", "hectaresToday"]);
      expect(byCode.mosquitoes).toHaveProperty("level");
      expect(byCode.mosquitoes).toHaveProperty("peakDate");

      const e7 = summary.zones.find((z) => z.id === "E7")!;
      const byPoint = data(await c.call("zone_forecast", { lat: e7.center.lat, lon: e7.center.lon }));
      expect(byPoint.zone).toBe("E7");

      const ref = summary.zones.find((z) => z.referencePlace)!.referencePlace!;
      const byName = data(await c.call("zone_forecast", { place: ref.toUpperCase() }));
      const named = summary.zones.find((z) => z.id === byName.zone)!;
      const names = [named.referencePlace ?? "", ...named.exposedPlaces.map((p) => p.name)].map((n) => n.toLowerCase());
      expect(names.some((n) => n.includes(ref.toLowerCase()))).toBe(true);

      const byNominatim = data(await c.call("zone_forecast", { place: "Catedral de Piura" }));
      const plazaZone = summary.zones.find(
        (z) => STUB_PLAZA.lat <= z.bounds.north && STUB_PLAZA.lat >= z.bounds.south && STUB_PLAZA.lon >= z.bounds.west && STUB_PLAZA.lon <= z.bounds.east,
      )!;
      expect(byNominatim.zone).toBe(plazaZone.id);

      const missing = await c.call("zone_forecast", { place: "Torre Eiffel" });
      expect(missing.isError).toBe(true);
      expect(data(missing)).toHaveProperty("error");
    });

    it("weekly_priorities, places_at_risk and recent_reports give their lists in order and within their limits", async () => {
      const c = clients[transport];
      const pri = data(await c.call("weekly_priorities", { limit: 3, idioma: "en" }));
      expect(pri).toMatchObject({ date: summary.today, cityMosquitoPeak: summary.forecast.mosquitoPeak });
      expect((pri.zones as Rpc[]).map((z) => z.zone)).toEqual(zonesByRank().slice(0, 3).map((z) => z.id));

      const places = data(await c.call("places_at_risk", { type: "school", limit: 5 }));
      const list = places.places as { kind: string; people: number }[];
      expect(list.length).toBeLessThanOrEqual(5);
      expect(list.every((p) => p.kind === "school")).toBe(true);

      const reports = data(await c.call("recent_reports", { days: 30 }));
      expect((reports.reports as unknown[]).length).toBeLessThanOrEqual(20);
      for (const r of reports.reports as Rpc[]) {
        expect(Object.keys(r).sort()).toEqual(["date", "depthCm", "note", "origin", "sourceUrl", "status", "statusText", "type", "zone"]);
      }
    });

    it("model_accuracy and sources answer with the summary's numbers and the sources with licenses, in both languages", async () => {
      const c = clients[transport];
      for (const idioma of ["es", "en"]) {
        const acc = data(await c.call("model_accuracy", { idioma }));
        expect(acc.hits).toMatchObject({ alone: summary.measurement.hitsAlone, withEarlierReports: summary.measurement.hitsWithReports, judged: summary.measurement.judged });
        expect((acc.auc as Rpc).value).toBe(summary.measurement.basinAuc);
        expect((acc.whereItFails as string[]).length).toBeGreaterThan(0);
        const src = data(await c.call("sources", { idioma }));
        for (const s of src.sources as Rpc[]) expect(s.license).toBeTruthy();
      }
      const es = data(await c.call("model_accuracy", {}));
      const en = data(await c.call("model_accuracy", { idioma: "en" }));
      expect((es.auc as Rpc).meaning).not.toBe((en.auc as Rpc).meaning);
    });

    it("a block that is not modeled gives an error that says so", async () => {
      const c = clients[transport];
      const es = await c.call("weekly_priorities", { area: "b5_5" });
      expect(es.isError).toBe(true);
      expect(es.content[0].text).toMatch(/^Error: .*b5_5.*todavía no está calculado/);
      const en = await c.call("weekly_priorities", { area: "b5_5", idioma: "en" });
      expect(en.content[0].text).toMatch(/not modeled yet/);
    });
  });
}

describe("tool properties (over HTTP)", () => {
  const zoneCode = fc
    .tuple(fc.constantFrom(..."ABCDEFGH"), fc.integer({ min: 1, max: 8 }), fc.boolean())
    .map(([l, n, lower]) => `${lower ? l.toLowerCase() : l}${n}`);

  const validCall = fc.oneof(
    fc.record({ name: fc.constant("zone_forecast"), args: zoneCode.map((zone) => ({ zone })) }),
    fc.record({ name: fc.constant("weekly_priorities"), args: fc.record({ limit: fc.integer({ min: 1, max: 20 }) }) }),
    fc.record({ name: fc.constant("places_at_risk"), args: fc.record({ limit: fc.integer({ min: 1, max: 50 }), type: fc.constantFrom("school", "health", "university", "market") }) }),
    fc.record({ name: fc.constant("recent_reports"), args: fc.record({ days: fc.integer({ min: 1, max: 30 }) }) }),
    fc.record({ name: fc.constant("model_accuracy"), args: fc.constant({}) }),
    fc.record({ name: fc.constant("sources"), args: fc.constant({}) }),
  );

  it("Property 1: results are mirrored", async () => {
    await fc.assert(
      fc.asyncProperty(validCall, async ({ name, args }) => {
        const r = await clients.http.call(name, args as Rpc);
        expect(JSON.parse(r.content[0].text)).toEqual(r.structuredContent);
      }),
      { numRuns: 15 },
    );
  });

  it("Property 3: answers keep their shape across languages", async () => {
    await fc.assert(
      fc.asyncProperty(validCall, async ({ name, args }) => {
        const es = data(await clients.http.call(name, { ...(args as Rpc), idioma: "es" }));
        const en = data(await clients.http.call(name, { ...(args as Rpc), idioma: "en" }));
        expect(sameShapeAndNumbers(es, en)).toBe(true);
      }),
      { numRuns: 12 },
    );
  });

  it("Property 4: forecasts carry their reliability", async () => {
    const m = summary.measurement;
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...FORECAST_TOOLS), fc.constantFrom("es", "en"), zoneCode, async (name, idioma, zone) => {
        const answer = data(await clients.http.call(name, { idioma, ...(name === "zone_forecast" ? { zone } : {}) }));
        expect(answer.date).toBe(summary.today);
        const sentence = String(answer.confidence);
        expect(sentence).toContain(`${m.hitsAlone}`);
        expect(sentence).toContain(`${m.hitsWithReports}`);
        expect(sentence).toContain(`${m.judged}`);
      }),
      { numRuns: 12 },
    );
  });

  it("Property 5: ranges are enforced", async () => {
    const outside = fc.oneof(fc.integer({ min: -100, max: 0 }), fc.integer({ min: 51, max: 1000 }));
    await fc.assert(
      fc.asyncProperty(fc.constantFrom("weekly_priorities", "places_at_risk", "recent_reports"), outside, fc.integer({ min: 1, max: 20 }), async (name, bad, good) => {
        const key = name === "recent_reports" ? "days" : "limit";
        const wrong = await clients.http.call(name, { [key]: bad });
        expect(wrong.isError).toBe(true);
        expect(wrong.content[0].text).toMatch(/^Error: /);
        const unknown = await clients.http.call(name, { [`x${good}`]: 1 });
        expect(unknown.isError).toBe(true);
        const right = data(await clients.http.call(name, { [key]: good }));
        const list = (right.zones ?? right.places ?? right.reports) as unknown[];
        expect(list.length).toBeLessThanOrEqual(name === "recent_reports" ? 20 : good);
      }),
      { numRuns: 12 },
    );
  });

  it("Property 6: zones resolve the same way", async () => {
    await fc.assert(
      fc.asyncProperty(zoneCode, fc.double({ min: 0.05, max: 0.95, noNaN: true }), fc.double({ min: 0.05, max: 0.95, noNaN: true }), async (code, fx, fy) => {
        const byCode = data(await clients.http.call("zone_forecast", { zone: code }));
        expect(byCode.zone).toBe(code.toUpperCase());
        const z = summary.zones.find((zone) => zone.id === code.toUpperCase())!;
        const lat = z.bounds.south + (z.bounds.north - z.bounds.south) * fy;
        const lon = z.bounds.west + (z.bounds.east - z.bounds.west) * fx;
        const byPoint = data(await clients.http.call("zone_forecast", { lat, lon }));
        expect(byPoint.zone).toBe(z.id);
        const outside = await clients.http.call("zone_forecast", { lat: summary.area.north + 0.01 + fy / 10, lon });
        expect(outside.isError).toBe(true);
        expect(data(outside)).toHaveProperty("error");
      }),
      { numRuns: 12 },
    );
  });

  it("Property 7: lists come in their stated order", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 50 }), fc.integer({ min: 1, max: 30 }), async (limit, days) => {
        const places = data(await clients.http.call("places_at_risk", { limit })).places as { people: number }[];
        for (let i = 1; i < places.length; i++) expect(places[i - 1].people).toBeGreaterThanOrEqual(places[i].people);
        const reports = data(await clients.http.call("recent_reports", { days })).reports as { date: string }[];
        for (let i = 1; i < reports.length; i++) expect(reports[i - 1].date >= reports[i].date).toBe(true);
        const oldest = new Date(Date.parse(`${summary.today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
        for (const r of reports) expect(r.date >= oldest && r.date <= summary.today).toBe(true);
      }),
      { numRuns: 10 },
    );
  });

  it("Property 8: the district filter ignores case and accents", async () => {
    const districts = [...new Set(summary.zones.map((z) => z.district).filter((d): d is string => Boolean(d)))];
    const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...districts), fc.boolean(), fc.constantFrom("upper", "lower", "same"), async (district, noAccents, kase) => {
        let asked = noAccents ? strip(district) : district;
        asked = kase === "upper" ? asked.toUpperCase() : kase === "lower" ? asked.toLowerCase() : asked;
        const zones = data(await clients.http.call("weekly_priorities", { district: asked, limit: 20 })).zones as { district: string }[];
        expect(zones.length).toBeGreaterThan(0);
        for (const z of zones) expect(z.district).toBe(district);
      }),
      { numRuns: 10 },
    );
  });
});
