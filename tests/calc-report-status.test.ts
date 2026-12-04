// Report status, in the order the brief checks it: in doubt, expired, confirmed, not verified. Reports are put in the data folder,
// `npm run calc` runs, and the statuses are read from the summary.
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { copyReplay, makeDataDir, readSummaryFile, removeDir, report, runCalc, writeReports } from "./helpers/calc";
import type { ReportSummary } from "../src/model/types";

// Two places about 3 km apart, so reports at one never confirm reports at the other.
const A = { lat: -5.19, lon: -80.64 };
const A_NEAR = { lat: -5.1905, lon: -80.64 }; // about 55 m from A
const B = { lat: -5.175, lon: -80.62 };
const C = { lat: -5.2, lon: -80.63 };

let dir: string;
let byId: Map<string, ReportSummary>;

beforeAll(async () => {
  dir = makeDataDir("wavecudo-status-");
  copyReplay(inject("baselineDir"), dir);
  writeReports(dir, [
    // in doubt: a puddle with a "dried up" report within 200 m, the same day
    report({ id: "doubt-water", type: "water", ...A, date: "2026-12-02" }),
    report({ id: "doubt-dried", type: "dried", ...A_NEAR, date: "2026-12-02" }),
    // expired: a puddle 4 days old, a container report 8 days old, a brigade puddle 5 days old
    report({ id: "old-water", type: "water", ...B, date: "2026-11-29" }),
    report({ id: "old-containers", type: "containers", ...B, date: "2026-11-25", containers: ["bucket"] }),
    report({ id: "old-brigade", type: "water", ...B, date: "2026-11-28", origin: "brigada", fromBrigade: true }),
    // confirmed: from a brigade
    report({ id: "brigade-water", type: "water", ...C, date: "2026-12-03", origin: "brigada", fromBrigade: true }),
    // confirmed: another water report within 200 m and one day (a container report says the same as a puddle)
    report({ id: "pair-water", type: "water", lat: -5.2, lon: -80.61, date: "2026-12-01" }),
    report({ id: "pair-containers", type: "containers", lat: -5.2005, lon: -80.61, date: "2026-12-02", containers: ["tire"] }),
    // not verified: alone, and a dried report that stays current
    report({ id: "alone-water", type: "water", lat: -5.18, lon: -80.65, date: "2026-12-03" }),
    report({ id: "alone-dried", type: "dried", lat: -5.185, lon: -80.65, date: "2026-11-20" }),
  ]);
  const result = await runCalc(dir);
  if (result.code !== 0) throw new Error(result.stderr + result.stdout);
  byId = new Map(readSummaryFile(dir).reports.map((r) => [r.id, r]));
});

afterAll(() => removeDir(dir));

describe("report status", () => {
  it("marks a puddle with a later or same-day dried report within 200 m as in doubt", () => {
    expect(byId.get("doubt-water")?.status).toBe("in_doubt");
    expect(byId.get("doubt-dried")?.status).not.toBe("in_doubt");
  });

  it("marks puddles older than 3 days and containers older than 7 days as expired, brigade reports too", () => {
    expect(byId.get("old-water")?.status).toBe("expired");
    expect(byId.get("old-containers")?.status).toBe("expired");
    expect(byId.get("old-brigade")?.status).toBe("expired");
  });

  it("marks a brigade report as confirmed", () => {
    expect(byId.get("brigade-water")?.status).toBe("confirmed");
  });

  it("confirms reports that another report within 200 m and one day says the same, water and containers together", () => {
    expect(byId.get("pair-water")?.status).toBe("confirmed");
    expect(byId.get("pair-containers")?.status).toBe("confirmed");
  });

  it("leaves a lone report not verified, with the days until it expires, and keeps a dried report current", () => {
    const water = byId.get("alone-water")!;
    expect(water.status).toBe("not_verified");
    expect(water.expiresInDays).toBe(4);
    const dried = byId.get("alone-dried")!;
    expect(dried.status).toBe("not_verified");
    expect(dried.expiresInDays).toBeNull();
  });
});