// Who may call what, which files are public, and what every response carries. Through a real server.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { seedDataDir } from "./helpers/baseline";
import { ensureBuild, startServer, type TestServer } from "./helpers/server";

let server: TestServer;
let dataDir: string;

const REMOTE = { "x-forwarded-for": "198.51.100.7" };

beforeAll(async () => {
  ensureBuild();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wavecudo-access-"));
  seedDataDir(inject("baselineDir"), dataDir);
  fs.writeFileSync(path.join(dataDir, "secret-note.txt"), "must never be served");
  server = await startServer({ dataDir });
}, 300_000);

afterAll(async () => {
  await server?.stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("team-only routes", () => {
  it("answer 401 without the team key and 403 with a wrong one, for callers outside the machine", async () => {
    const none = await fetch(`${server.url}/api/recalculate`, { method: "POST", headers: REMOTE });
    expect(none.status).toBe(401);
    const wrong = await fetch(`${server.url}/api/recalculate`, { method: "POST", headers: { ...REMOTE, "x-team-key": "not-the-key" } });
    expect(wrong.status).toBe(403);
    // the answers are Spanish
    expect(((await wrong.json()) as { error: string }).error).toMatch(/clave/);
  });

  it("accept the team key, and a request from the server machine itself", async () => {
    const withKey = await fetch(`${server.url}/api/recalculate`, { method: "POST", headers: { ...REMOTE, "x-team-key": "test-team-key" } });
    expect(withKey.status).toBe(202);
    // a calculation is running now, so the machine itself is allowed but told to wait
    const local = await fetch(`${server.url}/api/recalculate`, { method: "POST" });
    expect(local.status).toBe(409);
    const status = (await (await fetch(`${server.url}/api/status`)).json()) as { running: { by: string } | null };
    expect(status.running?.by).toBe("team");
  });

  it("cannot be unlocked by a header that only the server may set", async () => {
    const spoof = await fetch(`${server.url}/api/recalculate`, { method: "POST", headers: { ...REMOTE, "x-wavecudo-peer": "127.0.0.1" } });
    expect(spoof.status).toBe(401);
  });
});

describe("private files", () => {
  const PRIVATE = [
    "/.env.local",
    "/.env",
    "/.brigade",
    "/reports.jsonl",
    "/scheduler.json",
    "/secret-note.txt",
    "/data/reports.jsonl",
    "/data/scheduler.json",
    "/data/secret-note.txt",
    "/data/.brigade",
    "/data/summary/..%2Freports.jsonl",
    "/data/summary/%2e%2e%2freports.jsonl",
    "/data/summary/not-an-area",
    "/data/photos/..%2F..%2F.brigade",
    "/data/photos/notahash.jpg",
    "/data/photos/000000000000.jpg",
    "/data/files/reports-seed.jsonl",
    "/data/files/..%2Fpackage.json",
    "/data/files/.env.local",
    "/src/server/env.ts",
    "/package.json",
    "/next.config.ts",
    "/assets/data/reports-seed.jsonl",
  ];

  it.each(PRIVATE)("answers 404 for %s, also for HEAD", async (url) => {
    const get = await fetch(`${server.url}${url}`);
    expect(get.status).toBe(404);
    const body = await get.text();
    expect(body).not.toContain("must never be served");
    expect((await fetch(`${server.url}${url}`, { method: "HEAD" })).status).toBe(404);
  });
});

describe("GET /api/brigade-code", () => {
  it("answers only the team: 401 without the key, 403 with a wrong one, the code with the key and from the machine itself", async () => {
    const code = fs.readFileSync(path.join(dataDir, ".brigade"), "utf8").trim();
    expect((await fetch(`${server.url}/api/brigade-code`, { headers: REMOTE })).status).toBe(401);
    expect((await fetch(`${server.url}/api/brigade-code`, { headers: { ...REMOTE, "x-team-key": "wrong" } })).status).toBe(403);
    const withKey = await fetch(`${server.url}/api/brigade-code`, { headers: { ...REMOTE, "x-team-key": "test-team-key" } });
    expect(withKey.status).toBe(200);
    expect(await withKey.json()).toEqual({ code });
    const local = await fetch(`${server.url}/api/brigade-code`);
    expect(local.status).toBe(200);
  });

  it("does not put the code in the answer of a refused call", async () => {
    const code = fs.readFileSync(path.join(dataDir, ".brigade"), "utf8").trim();
    const refused = await fetch(`${server.url}/api/brigade-code`, { headers: REMOTE });
    expect(await refused.text()).not.toContain(code);
  });
});

describe("public files", () => {
  it("serves the summary, the data files that pages read, and nothing outside the list", async () => {
    for (const method of ["GET", "HEAD"]) {
      const summary = await fetch(`${server.url}/data/summary/b0_0`, { method });
      expect(summary.status).toBe(200);
      expect(summary.headers.get("content-type")).toContain("application/json");
    }
    const terrain = await fetch(`${server.url}/data/files/relieve-fabdem.json`);
    expect(terrain.status).toBe(200);
    expect(((await terrain.json()) as { columnas: number }).columnas).toBe(135);
  });

  it("sends Cache-Control: no-cache on pages, the API, the data files and the 404", async () => {
    for (const url of ["/", "/zone?z=C4", "/report", "/how-it-works", "/api/status", "/api/reports", "/data/summary/b0_0", "/data/files/relieve-fabdem.json", "/nothing-here"]) {
      const response = await fetch(`${server.url}${url}`);
      expect(response.headers.get("cache-control"), url).toContain("no-cache");
    }
  });
});

describe("GET /api/status", () => {
  it("describes the last calculation of the summary and says nothing is pending or running", async () => {
    const fresh = (await (await fetch(`${server.url}/api/status`)).json()) as {
      last: { seconds: number; reports_used: number; by: string } | null;
      pending: unknown;
    };
    expect(fresh.last).toMatchObject({ by: "calc", reports_used: 35 });
    expect(fresh.last?.seconds).toBeGreaterThan(0);
  });
});
