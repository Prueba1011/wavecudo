// City blocks through the real server and the calc command: requests, the terrain crop, the limits, naming, and modeling a block.
// The crop needs the terrain mosaic in assets/dem/ (19.6 MB, not in git); without it these tests skip with a message.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { seedDataDir } from "./helpers/baseline";
import { ROOT } from "./helpers/calc";
import { startNominatimNewsStub } from "./helpers/news-stubs";
import { ensureBuild, startServer, type TestServer } from "./helpers/server";

const MOSAIC = path.join(ROOT, "assets", "dem", "S06W081_FABDEM.tif");
const hasMosaic = fs.existsSync(MOSAIC);
if (!hasMosaic) console.warn("areas tests skipped: the terrain mosaic assets/dem/S06W081_FABDEM.tif is missing (see BRIEF.md section 3)");

interface Area {
  id: string;
  name: { es: string; en: string };
  status: string;
  bounds: { north: number; south: number; west: number; east: number };
  terrainReady: boolean;
  hasSummary: boolean;
}

let server: TestServer;
let dataDir: string;
let nominatim: Awaited<ReturnType<typeof startNominatimNewsStub>>;
let addressCounter = 0;
const nextAddress = () => `198.18.${Math.floor(++addressCounter / 250)}.${addressCounter % 250}`;

async function ask(lat: number, lon: number, address = nextAddress(), s = server): Promise<Response> {
  return fetch(`${s.url}/api/areas`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": address }, body: JSON.stringify({ lat, lon }) });
}
async function list(s = server): Promise<Area[]> {
  return ((await (await fetch(`${s.url}/api/areas`)).json()) as { areas: Area[] }).areas;
}

/** Bounds of a block from the pixel formula: north = −5 − y / 3600, west = −81 + x / 3600, x = 1246 + 135 × east, y = 605 + 135 × south. */
function formula(east: number, south: number) {
  const x = 1246 + 135 * east;
  const y = 605 + 135 * south;
  return { north: -5 - y / 3600, south: -5 - (y + 135) / 3600, west: -81 + x / 3600, east: -81 + (x + 135) / 3600 };
}
const center = (b: { north: number; south: number; west: number; east: number }) => ({ lat: (b.north + b.south) / 2, lon: (b.west + b.east) / 2 });

describe.skipIf(!hasMosaic)("city blocks", () => {
  beforeAll(async () => {
    ensureBuild();
    nominatim = await startNominatimNewsStub();
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wavecudo-areas-"));
    seedDataDir(inject("baselineDir"), dataDir);
    server = await startServer({ dataDir, env: { NOMINATIM_URL: nominatim.url, MODEL_REQUESTED_AREAS: "false" } });
  });

  afterAll(async () => {
    await server?.stop();
    await nominatim?.stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it("lists the main block as modeled, with its terrain ready", async () => {
    const areas = await list();
    expect(areas[0]).toMatchObject({ id: "b0_0", status: "modeled", terrainReady: true, hasSummary: true });
  });

  it("requesting a block east of the main one stores it as requested, crops its terrain at once and names it", async () => {
    const b = formula(1, 0);
    const started = Date.now();
    const response = await ask(center(b).lat, center(b).lon);
    expect(response.status).toBe(201);
    expect(Date.now() - started).toBeLessThan(5000);
    const body = (await response.json()) as { area: Area; created: boolean };
    expect(body.created).toBe(true);
    expect(body.area).toMatchObject({ id: "b1_0", status: "requested", terrainReady: true });
    const terrain = (await (await fetch(`${server.url}/data/terrain/b1_0`)).json()) as { columnas: number; filas: number; z: number[]; celda_m: number[]; norte: number; oeste: number };
    expect(terrain.columnas).toBe(135);
    expect(terrain.z).toHaveLength(135 * 135);
    expect(terrain.norte).toBeCloseTo(b.north, 9);
    expect(terrain.oeste).toBeCloseTo(b.west, 9);
    // the cell size follows the latitude and matches the main block's file
    const main = (await (await fetch(`${server.url}/data/files/relieve-fabdem.json`)).json()) as { celda_m: number[]; z: number[] };
    expect(terrain.celda_m).toEqual(main.celda_m);
    // the name comes from Nominatim reverse geocoding in the background
    let named = "";
    for (let i = 0; i < 50 && !named.includes("·"); i++) {
      named = (await list()).find((a) => a.id === "b1_0")!.name.es;
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(named).toBe("Veintiséis de Octubre · Ciudad de Dios");
  });

  it("neighboring blocks join smoothly at their shared edge", async () => {
    const main = (await (await fetch(`${server.url}/data/files/relieve-fabdem.json`)).json()) as { z: number[] };
    const east = (await (await fetch(`${server.url}/data/terrain/b1_0`)).json()) as { z: number[] };
    // column 134 of b0_0 and column 0 of b1_0 are neighbors in the mosaic: heights change smoothly across the edge
    let diff = 0;
    for (let r = 0; r < 135; r++) diff = Math.max(diff, Math.abs(main.z[r * 135 + 134] - east.z[r * 135]));
    expect(diff).toBeLessThan(15);
  });

  it("refuses a point outside the terrain mosaic with a plain message", async () => {
    const response = await ask(-4.5, -80.6);
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toMatch(/fuera del relieve/);
  });

  it("accepts 5 requests per address every 10 minutes", async () => {
    const address = "192.0.2.200";
    const b = formula(1, 0);
    for (let i = 0; i < 5; i++) expect((await ask(center(b).lat, center(b).lon, address)).status).toBe(201);
    expect((await ask(center(b).lat, center(b).lon, address)).status).toBe(429);
  });

  it("Property 1: blocks tile the city", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: -3, max: 3 }), fc.integer({ min: -3, max: 3 }), fc.double({ min: 0.01, max: 0.99, noNaN: true }), fc.double({ min: 0.01, max: 0.99, noNaN: true }), async (e, s, fx, fy) => {
        const b = formula(e, s);
        const lat = b.south + (b.north - b.south) * fy;
        const lon = b.west + (b.east - b.west) * fx;
        const r = (await (await ask(lat, lon)).json()) as { area: Area };
        expect(r.area.id).toBe(`b${e}_${s}`);
        expect(r.area.bounds.north).toBeCloseTo(b.north, 9);
        expect(r.area.bounds.west).toBeCloseTo(b.west, 9);
        // the neighbor to the east starts where this one ends, and the one to the south where this one ends
        expect(formula(e + 1, s).west).toBeCloseTo(b.east, 12);
        expect(formula(e, s + 1).north).toBeCloseTo(b.south, 12);
      }),
      { numRuns: 8 },
    );
  });

  it("Property 2: requesting a block is idempotent", async () => {
    await fc.assert(
      fc.asyncProperty(fc.double({ min: 0.01, max: 0.99, noNaN: true }), fc.double({ min: 0.01, max: 0.99, noNaN: true }), async (fx, fy) => {
        const b = formula(1, 0);
        const before = (await list()).length;
        const r = (await (await ask(b.south + (b.north - b.south) * fy, b.west + (b.east - b.west) * fx)).json()) as { area: Area; created: boolean };
        expect(r.area.id).toBe("b1_0");
        expect(r.created).toBe(false);
        expect((await list()).length).toBe(before);
      }),
      { numRuns: 6 },
    );
  });

  it("Property 3: the mosaic bounds the requests", async () => {
    await fc.assert(
      fc.asyncProperty(fc.oneof(fc.double({ min: -9, max: -6.01, noNaN: true }), fc.double({ min: -4.99, max: -2, noNaN: true })), fc.double({ min: -80.9, max: -80.1, noNaN: true }), async (lat, lon) => {
        expect((await ask(lat, lon)).status).toBe(400);
      }),
      { numRuns: 6 },
    );
  });

  it("Property 4: request limits hold (5 per address, 20 waiting)", async () => {
    // fill the queue up to 20 waiting blocks from many addresses
    let waiting = (await list()).filter((a) => a.status === "requested").length;
    let e = -8;
    let s = -4;
    while (waiting < 20) {
      const r = await ask(center(formula(e, s)).lat, center(formula(e, s)).lon);
      expect([201]).toContain(r.status);
      if (((await r.json()) as { created: boolean }).created) waiting++;
      e++;
      if (e > 8) {
        e = -8;
        s++;
      }
    }
    // a new block now waits for a place in the queue
    const refused = await ask(center(formula(10, 10)).lat, center(formula(10, 10)).lon);
    expect(refused.status).toBe(429);
    expect((await list()).filter((a) => a.status === "requested").length).toBe(20);
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 6, max: 9 }), async (tries) => {
        const address = nextAddress();
        let accepted = 0;
        for (let i = 0; i < tries; i++) if ((await ask(center(formula(1, 0)).lat, center(formula(1, 0)).lon, address)).status === 201) accepted++;
        expect(accepted).toBe(5);
      }),
      { numRuns: 3 },
    );
  });

  it("npm run calc -- --area writes the block's summary and marks it modeled", () => {
    const result = spawnSync("npm run --silent calc -- --area b1_0", {
      cwd: ROOT,
      shell: true,
      encoding: "utf8",
      env: { ...process.env, DATA_DIR: dataDir, WAVECUDO_TODAY: "2026-12-03", WAVECUDO_OFFLINE: "1" },
      timeout: 600_000,
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("calc b1_0");
    const summary = JSON.parse(fs.readFileSync(path.join(dataDir, "summary-b1_0.json"), "utf8")) as { area: { id: string; isMainBlock: boolean }; replay2023: unknown; zones: unknown[] };
    expect(summary.area).toMatchObject({ id: "b1_0", isMainBlock: false });
    expect(summary.replay2023).toBeNull();
    expect(summary.zones).toHaveLength(64);
    const registry = JSON.parse(fs.readFileSync(path.join(dataDir, "areas.json"), "utf8")) as { areas: Area[] };
    expect(registry.areas.find((a) => a.id === "b1_0")!.status).toBe("modeled");
  });

  it("the MCP tools answer for a modeled block", async () => {
    // the calc command above blocked this process for a while, so a kept-alive connection may be closed: ask on a new one
    const call = () =>
      fetch(`${server.url}/api/agents`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": nextAddress() },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "weekly_priorities", arguments: { area: "b1_0", limit: 2 } } }),
      });
    const response = await call().catch(() => call());
    const body = (await response.json()) as { result: { isError?: boolean; structuredContent: { zones: unknown[] } } };
    expect(body.result.isError).toBeFalsy();
    expect(body.result.structuredContent.zones).toHaveLength(2);
  });
});

describe("news search without a key", () => {
  let bare: TestServer;
  let bareDir: string;

  beforeAll(async () => {
    ensureBuild();
    bareDir = fs.mkdtempSync(path.join(os.tmpdir(), "wavecudo-nokey-"));
    seedDataDir(inject("baselineDir"), bareDir);
    bare = await startServer({ dataDir: bareDir, env: { FIRECRAWL_API_KEY: "" } });
  });

  afterAll(async () => {
    await bare?.stop();
    fs.rmSync(bareDir, { recursive: true, force: true });
  });

  it("keeps the search off: 400 to an on-demand search, and the team page says so", async () => {
    const team = { "x-team-key": "test-team-key", "x-forwarded-for": "203.0.113.70" };
    const search = await fetch(`${bare.url}/api/news/search`, { method: "POST", headers: team });
    expect(search.status).toBe(400);
    expect(((await search.json()) as { error: string }).error).toMatch(/falta la clave/);
    const view = (await (await fetch(`${bare.url}/api/news`, { headers: team })).json()) as { searchOn: boolean };
    expect(view.searchOn).toBe(false);
  });
});
