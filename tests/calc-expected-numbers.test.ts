// The numbers BRIEF.md sections 4 and 6 expect with the stored weather (assets/data/clima-ahora.json) and today = 3 December 2026,
// read from the summary that `npm run calc` writes. Tolerances are the brief's.
import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, inject, it } from "vitest";
import { readSummaryFile, summaryBytes } from "./helpers/calc";
import type { Summary } from "../src/model/types";

let summary: Summary;
let dir: string;
beforeAll(() => {
  dir = inject("baselineDir");
  summary = readSummaryFile(dir);
});

describe("the model with the stored weather and today = 3 December 2026", () => {
  it("runs for 3 December 2026, epidemiological week 48", () => {
    expect(summary.today).toBe("2026-12-03");
    expect(summary.epiWeek).toMatchObject({ year: 2026, week: 48, start: "2026-11-29" });
    expect(summary.grid.zoneCount).toBe(64);
  });

  it("keeps the mass balance error below 0.1 % on every day", () => {
    expect(summary.calculation.worstBalanceError).toBeLessThan(0.001);
  });

  it("measures the model on the 35 judged reports: 22 alone and 25 with earlier reports, within 2", () => {
    const m = summary.measurement;
    expect(m.judged).toBe(35);
    expect(Math.abs(m.hitsAlone - 22)).toBeLessThanOrEqual(2);
    expect(Math.abs(m.hitsWithReports - 25)).toBeLessThanOrEqual(2);
    expect(m.hitsAlone + m.falseAlarmsAlone + m.missedAlone).toBe(35);
    expect(m.hitsWithReports + m.falseAlarmsWithReports + m.missedWithReports).toBe(35);
  });

  it("scores the blind basins at an AUC of 0.649, within 0.01, over 23 basins", () => {
    expect(summary.measurement.basinCount).toBe(23);
    expect(Math.abs((summary.measurement.basinAuc ?? 0) - 0.649)).toBeLessThanOrEqual(0.01);
  });

  it("finds the press-reported flooded places wet: 3 of 5", () => {
    expect(summary.measurement.pressWet).toBe(3);
    expect(summary.measurement.pressTotal).toBe(5);
  });

  it("puts the city mosquito peak on 11 December and the first cases on 27 December, week 52, 16 days later", () => {
    expect(summary.forecast.mosquitoPeak).toBe("2026-12-11");
    expect(summary.forecast.peakAtEndOfForecast).toBe(false);
    expect(summary.forecast.daysToCases).toBe(16);
    expect(summary.forecast.casesStart).toBe("2026-12-27");
    expect(summary.forecast.casesStartWeek).toEqual({ year: 2026, week: 52 });
  });

  it("shows the weeks 41 to 50, with week 48 as the current one and 49 and 50 as forecast", () => {
    expect(summary.weeks.map((w) => w.week)).toEqual([41, 42, 43, 44, 45, 46, 47, 48, 49, 50]);
    expect(summary.weeks.filter((w) => w.current).map((w) => w.week)).toEqual([48]);
    expect(summary.weeks.filter((w) => w.forecast).map((w) => w.week)).toEqual([49, 50]);
  });

  it("has 6 zones with a high alert (C4, E5, E7, E8, E4, C3) and 7 with a medium alert", () => {
    const high = summary.zones.filter((z) => z.alert.level === "high").map((z) => z.id);
    expect(high.sort()).toEqual(["C3", "C4", "E4", "E5", "E7", "E8"]);
    expect(summary.zones.filter((z) => z.alert.level === "medium")).toHaveLength(7);
  });

  it("gives zone C4 the action of the brief's example", () => {
    const c4 = summary.zones.find((z) => z.id === "C4");
    expect(c4?.priority.action.en).toBe(
      "Remove breeding sites and fumigate before Dec 10; warn 4 schools, 2 universities or institutes and 1 market",
    );
    expect(c4?.priority.action.es).toBe(
      "Eliminar criaderos y fumigar antes del 10 dic; avisar a 4 colegios, 2 universidades o institutos y 1 mercado",
    );
  });

  it("keeps the summary under 300 KB", () => {
    expect(summaryBytes(dir)).toBeLessThan(300 * 1024);
  });
});

describe("the 2023 replay", () => {
  it("is stored in the data folder", () => {
    expect(fs.existsSync(path.join(dir, "replay-2023.json"))).toBe(true);
    expect(summary.replay2023).not.toBeNull();
  });

  it("warns in week 11, 18 March 2023, 9 weeks before the real peak", () => {
    const r = summary.replay2023!;
    expect(r.warningDate).toBe("2023-03-18");
    expect(r.warningWeek).toBe(11);
    expect(r.weeksOfWarning).toBe(9);
  });

  it("puts the model peak in week 19, one week before the real peak in week 20", () => {
    const r = summary.replay2023!;
    expect(r.modelPeakWeek).toBe(19);
    expect(r.realPeakWeek).toBe(20);
    expect(r.peakWeeksEarly).toBe(1);
  });

  it("scores the blind basins at an AUC of 0.565, within 0.01, and finds 3 of 5 press places wet", () => {
    const r = summary.replay2023!;
    expect(Math.abs((r.basinAuc ?? 0) - 0.565)).toBeLessThanOrEqual(0.01);
    expect(r.pressWet).toBe(3);
    expect(r.pressTotal).toBe(5);
  });

  it("keeps its own mass balance error below 0.1 %", () => {
    expect(summary.replay2023!.worstBalanceError).toBeLessThan(0.001);
  });
});
