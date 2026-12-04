// Calendar edges, seen through `npm run calc`: epidemiological weeks across the new year, a "today" that the weather does not cover,
// and the storage of the 2023 replay (a normal run reads it, --2023 redoes it). Two calculations serve all of this.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { ROOT, copyReplay, makeDataDir, readSummaryFile, removeDir, runCalc } from "./helpers/calc";
import type { Replay2023, Summary } from "../src/model/types";

const SHIFT_DAYS = 27;
const MARKER = "stored-before-this-run";

function shiftDate(text: string, days: number): string {
  const ms = Date.UTC(Number(text.slice(0, 4)), Number(text.slice(5, 7)) - 1, Number(text.slice(8, 10))) + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10) + text.slice(10);
}

describe("epidemiological weeks across the new year", () => {
  let dir: string;
  let summary: Summary;
  let stdout: string;
  beforeAll(async () => {
    dir = makeDataDir("wavecudo-newyear-");
    copyReplay(inject("baselineDir"), dir, MARKER);
    // The stored forecast, shifted 27 days later: the series now runs from 29 September 2026 to 14 January 2027.
    const backup = JSON.parse(fs.readFileSync(path.join(ROOT, "assets", "data", "clima-ahora.json"), "utf8"));
    backup.respuesta.daily.time = backup.respuesta.daily.time.map((t: string) => shiftDate(t, SHIFT_DAYS));
    backup.respuesta.hourly.time = backup.respuesta.hourly.time.map((t: string) => shiftDate(t, SHIFT_DAYS));
    fs.writeFileSync(
      path.join(dir, "weather-now.json"),
      JSON.stringify({ fuente: "test", consulta: "test", descargado: "2026-12-30", respuesta: backup.respuesta }),
    );
    const result = await runCalc(dir, [], { WAVECUDO_TODAY: "2026-12-30" });
    if (result.code !== 0) throw new Error(result.stderr + result.stdout);
    stdout = result.stdout;
    summary = readSummaryFile(dir);
  });
  afterAll(() => removeDir(dir));

  it("puts 30 December 2026 in week 52 of 2026", () => {
    expect(summary.today).toBe("2026-12-30");
    expect(summary.epiWeek).toMatchObject({ year: 2026, week: 52, start: "2026-12-27" });
  });

  it("follows week 52 of 2026 with weeks 1 and 2 of 2027, and counts them in the alert", () => {
    const last3 = summary.weeks.slice(-3).map((w) => ({ year: w.year, week: w.week, start: w.start }));
    expect(last3).toEqual([
      { year: 2026, week: 52, start: "2026-12-27" },
      { year: 2027, week: 1, start: "2027-01-03" },
      { year: 2027, week: 2, start: "2027-01-10" },
    ]);
    expect(summary.weeks.filter((w) => w.current).map((w) => w.start)).toEqual(["2026-12-27"]);
    for (const z of summary.zones) {
      const values = z.mosquitoByWeek.slice(-3);
      expect(z.alert.value).toBe(Math.max(...values));
    }
  });

  it("reads the stored 2023 replay in a normal run and does not redo it", () => {
    expect(stdout).not.toContain("with the 2023 replay");
    expect(summary.replay2023?.computedAt).toBe(MARKER);
  });
});

describe("a today that the weather series does not cover", () => {
  let dir: string;
  let summary: Summary;
  let stdout: string;
  beforeAll(async () => {
    dir = makeDataDir("wavecudo-lastdate-");
    copyReplay(inject("baselineDir"), dir, MARKER);
    const result = await runCalc(dir, ["--2023"], { WAVECUDO_TODAY: "2027-03-01" });
    if (result.code !== 0) throw new Error(result.stderr + result.stdout);
    stdout = result.stdout;
    summary = readSummaryFile(dir);
  });
  afterAll(() => removeDir(dir));

  it("uses the last date of the series before it", () => {
    expect(summary.today).toBe("2026-12-18");
    expect(summary.days.dates[summary.days.todayIndex]).toBe("2026-12-18");
    expect(summary.epiWeek.week).toBe(50);
  });

  it("redoes the 2023 replay with --2023 and gets the same numbers as the stored one", () => {
    expect(stdout).toContain("with the 2023 replay");
    const stored = JSON.parse(fs.readFileSync(path.join(inject("baselineDir"), "replay-2023.json"), "utf8")) as Replay2023;
    const redone = summary.replay2023!;
    expect(redone.computedAt).not.toBe(MARKER);
    expect({ ...redone, computedAt: "" }).toEqual({ ...stored, computedAt: "" });
  });
});