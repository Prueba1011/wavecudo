// POST /api/reports and GET /api/reports through a real server: the validation matrix, the limits, the brigade code and the photo.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { seedDataDir } from "./helpers/baseline";
import { ensureBuild, startServer, type TestServer } from "./helpers/server";

let server: TestServer;
let dataDir: string;
let addressCounter = 0;

/** Each test uses its own "client address" so the rate limit of one does not reach the others. */
function address(): string {
  addressCounter++;
  return `203.0.113.${addressCounter}`;
}

const valid = { type: "charco", lat: -5.19, lon: -80.63, depth_cm: 30 };

async function post(body: unknown, ip = address(), raw?: string): Promise<Response> {
  return fetch(`${server.url}/api/reports`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: raw ?? JSON.stringify(body),
  });
}

async function stored(id: string): Promise<Record<string, unknown>> {
  const all = (await (await fetch(`${server.url}/api/reports`)).json()) as { reports: Record<string, unknown>[] };
  const found = all.reports.find((r) => r.id === id);
  if (!found) throw new Error(`report ${id} not listed`);
  return found;
}

/** The brigade code the server made on its first start, read from the data folder of this test server. */
function brigadeCodeOfServer(): string {
  return fs.readFileSync(path.join(dataDir, ".brigade"), "utf8").trim();
}

beforeAll(async () => {
  ensureBuild();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wavecudo-http-"));
  seedDataDir(inject("baselineDir"), dataDir);
  server = await startServer({ dataDir });
}, 300_000);

afterAll(async () => {
  await server?.stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("POST /api/reports", () => {
  it("stores a report, answers 201 and lists it with the wire names", async () => {
    const response = await post({ ...valid, note: "Av. Grau", origin: "gps", precision: 12.6 });
    expect(response.status).toBe(201);
    const { report } = (await response.json()) as { report: Record<string, unknown> };
    expect(report.id).toMatch(/^[0-9a-f]{12}$/);
    const listed = await stored(report.id as string);
    expect(listed).toMatchObject({ type: "charco", lat: -5.19, lon: -80.63, depth_cm: 30, origin: "gps", precision: 13, note: "Av. Grau", from_brigade: false });
    expect(listed.date).toBe("2026-12-03");
  });

  it("lists the 35 news reports of the first run, without photos", async () => {
    const all = (await (await fetch(`${server.url}/api/reports`)).json()) as { reports: { origin: string; photo_url: unknown }[] };
    expect(all.reports.filter((r) => r.origin === "noticia")).toHaveLength(35);
    expect(JSON.stringify(all)).not.toContain("data:image");
  });

  it.each([
    ["an unknown type", { ...valid, type: "inundacion" }],
    ["a missing type", { lat: -5.19, lon: -80.63 }],
    ["a latitude that is not a number", { ...valid, lat: "x" }],
    ["a point north of Piura", { ...valid, lat: -4.9 }],
    ["a point west of Piura", { ...valid, lon: -81 }],
    ["a date that does not exist", { ...valid, date: "2026-02-30" }],
    ["a date in the wrong format", { ...valid, date: "03/12/2026" }],
    ["no depth for a puddle", { type: "charco", lat: -5.19, lon: -80.63 }],
    ["a depth of 0", { ...valid, depth_cm: 0 }],
    ["a depth of 201", { ...valid, depth_cm: 201 }],
    ["containers with no valid type", { type: "recipientes", lat: -5.19, lon: -80.63, containers: ["car", 5] }],
    ["a photo that is not an image", { ...valid, photo: "data:text/plain;base64,aGVsbG8=" }],
    ["a photo that says JPEG but is not", { ...valid, photo: "data:image/jpeg;base64,aGVsbG8gd29ybGQ=" }],
    ["a link that is not http", { ...valid, source_url: "ftp://example.com/x" }],
    ["a link with a space", { ...valid, source_url: "https://example.com/a b" }],
    ["a precision that is negative", { ...valid, precision: -3 }],
    ["a body that is a list", [valid]],
  ])("answers 400 for %s", async (_name, body) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    const answer = (await response.json()) as { error: string };
    expect(answer.error.length).toBeGreaterThan(5);
  });

  it("answers 400 for text that is not JSON", async () => {
    expect((await post(null, address(), "not json")).status).toBe(400);
  });

  it("answers 413 for an empty body and for a body over 600,000 bytes", async () => {
    expect((await post(null, address(), "")).status).toBe(413);
    expect((await post(null, address(), JSON.stringify({ ...valid, note: "x".repeat(600_001) }))).status).toBe(413);
  });

  it("uses today's Lima date when the date is missing, and accepts any valid date", async () => {
    const a = (await (await post(valid)).json()) as { report: { id: string } };
    expect((await stored(a.report.id)).date).toBe("2026-12-03");
    const b = (await (await post({ ...valid, date: "2026-11-20" })).json()) as { report: { id: string } };
    expect((await stored(b.report.id)).date).toBe("2026-11-20");
    const c = (await (await post({ ...valid, date: "2027-01-05" })).json()) as { report: { id: string } };
    expect((await stored(c.report.id)).date).toBe("2027-01-05");
  });

  it("stores origin map when the origin is not one of gps, map, brigada, noticia", async () => {
    const a = (await (await post({ ...valid, origin: "twitter" })).json()) as { report: { id: string } };
    expect((await stored(a.report.id)).origin).toBe("map");
    const b = (await (await post({ ...valid, origin: "noticia", source_url: "https://example.com/noticia-1" })).json()) as { report: { id: string } };
    expect(await stored(b.report.id)).toMatchObject({ origin: "noticia", source_url: "https://example.com/noticia-1" });
  });

  it("drops invalid container types, keeps the first 30, and keeps no containers on other types", async () => {
    const list = ["bucket", "car", "tire", ...Array.from({ length: 40 }, () => "tank")];
    const a = (await (await post({ type: "recipientes", lat: -5.19, lon: -80.63, containers: list })).json()) as { report: { id: string } };
    const listed = (await stored(a.report.id)).containers as string[];
    expect(listed).toHaveLength(30);
    expect(listed.slice(0, 3)).toEqual(["bucket", "tire", "tank"]);
    const b = (await (await post({ ...valid, containers: ["bucket"] })).json()) as { report: { id: string } };
    expect((await stored(b.report.id)).containers).toEqual([]);
  });

  it("removes < and > from the note and keeps 240 characters; caps the precision at 100,000", async () => {
    const a = (await (await post({ ...valid, note: `<b>${"x".repeat(300)}</b>`, precision: 999_999.4 })).json()) as { report: { id: string } };
    const listed = await stored(a.report.id);
    expect(listed.note).not.toMatch(/[<>]/);
    expect((listed.note as string).length).toBe(240);
    expect(listed.precision).toBe(100_000);
  });

  it("stores a JPEG photo as photos/<12 hex>.jpg and serves it", async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
    const response = await post({ ...valid, photo: `data:image/jpeg;base64,${jpeg.toString("base64")}` });
    expect(response.status).toBe(201);
    const { report } = (await response.json()) as { report: { id: string; photo_url: string } };
    expect(report.photo_url).toBe(`/data/photos/${report.id}.jpg`);
    expect(fs.existsSync(path.join(dataDir, "photos", `${report.id}.jpg`))).toBe(true);
    const photo = await fetch(`${server.url}${report.photo_url}`);
    expect(photo.status).toBe(200);
    expect(photo.headers.get("content-type")).toBe("image/jpeg");
    expect(Buffer.from(await photo.arrayBuffer())).toEqual(jpeg);
  });

  it("answers 429 on the 41st accepted report from one address in 10 minutes, and not for another address", async () => {
    const ip = address();
    for (let i = 0; i < 40; i++) expect((await post(valid, ip)).status).toBe(201);
    expect((await post(valid, ip)).status).toBe(429);
    expect((await post(valid, address())).status).toBe(201);
  });

  it("asks for a recalculation after the 2-minute wait", async () => {
    await post(valid);
    const status = (await (await fetch(`${server.url}/api/status`)).json()) as { pending: { reason: string; in_seconds: number } | null };
    expect(status.pending?.reason).toBe("reports");
    expect(status.pending?.in_seconds).toBeGreaterThan(100);
    expect(status.pending?.in_seconds).toBeLessThanOrEqual(120);
  });
});

describe("the brigade code", () => {
  it("makes a brigade report only with the right code, and stores other brigade reports as resident reports", async () => {
    const code = brigadeCodeOfServer();
    expect(code).toMatch(/^[0-9a-f]{8}$/);
    const right = (await (await post({ ...valid, origin: "brigada", brigade_code: code })).json()) as { report: { id: string } };
    const wrong = (await (await post({ ...valid, origin: "brigada", brigade_code: "00000000" })).json()) as { report: { id: string } };
    const none = (await (await post({ ...valid, origin: "brigada" })).json()) as { report: { id: string } };
    expect(await stored(right.report.id)).toMatchObject({ origin: "brigada", from_brigade: true });
    expect(await stored(wrong.report.id)).toMatchObject({ origin: "brigada", from_brigade: false });
    expect(await stored(none.report.id)).toMatchObject({ origin: "brigada", from_brigade: false });
  });

  it("never shows the code in a response", async () => {
    const code = brigadeCodeOfServer();
    for (const url of ["/api/reports", "/api/status", "/data/summary/b0_0"]) {
      expect(await (await fetch(`${server.url}${url}`)).text()).not.toContain(code);
    }
  });
});
