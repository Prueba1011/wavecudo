// The shape of the daily summary: both languages, layers, ranking, reports. Read from the file `npm run calc` writes.
import { beforeAll, describe, expect, inject, it } from "vitest";
import { readSummaryFile } from "./helpers/calc";
import { decompressLayer } from "../src/model/layers";
import type { Summary } from "../src/model/types";

let s: Summary;
beforeAll(() => {
  s = readSummaryFile(inject("baselineDir"));
});

describe("the daily summary", () => {
  it("names the block, the terrain, the engine and the time it was made", () => {
    expect(s.version).toBeGreaterThan(0);
    expect(s.area.id).toBe("b0_0");
    expect(s.area.isMainBlock).toBe(true);
    expect(s.terrain.length).toBeGreaterThan(0);
    expect(s.engine).toBe("cpu");
    expect(Number.isNaN(Date.parse(s.generatedAt))).toBe(false);
    expect(s.grid).toMatchObject({ columns: 135, rows: 135, zoneCells: 17 });
  });

  it("lists the visible days from today - 14 to the last forecast day, with today's index", () => {
    expect(s.days.dates).toHaveLength(14 + 1 + 15);
    expect(s.days.dates[s.days.todayIndex]).toBe(s.today);
    expect(s.days.dates[0]).toBe("2026-11-19");
    expect(s.days.dates.at(-1)).toBe("2026-12-18");
    expect(s.rain.dailyMm).toHaveLength(s.days.dates.length);
    expect(s.rain.lastDay).toBe("2026-12-18");
  });

  it("gives the rain source, the dengue totals and the storm in both languages", () => {
    for (const text of [s.rain.source, s.dengue!.department, s.dengue!.source, s.dengue!.context]) {
      expect(text.es.length).toBeGreaterThan(10);
      expect(text.en.length).toBeGreaterThan(10);
      expect(text.es).not.toBe(text.en);
    }
    expect(s.rain.storm).toMatchObject({ from: "2026-11-26", to: "2026-11-27", mm: 108, pressMm: 117.6 });
  });

  it("has Minsa's numbers for the three districts", () => {
    expect(s.dengue!.districts.map((d) => d.name).sort()).toEqual(["Castilla", "Piura", "Veintiséis de Octubre"]);
  });

  it("gives every zone reasons and one action in Spanish and English", () => {
    expect(s.zones).toHaveLength(64);
    for (const z of s.zones) {
      expect(z.priority.action.es.length).toBeGreaterThan(0);
      expect(z.priority.action.en.length).toBeGreaterThan(0);
      for (const reason of z.priority.reasons) {
        expect(reason.es.length).toBeGreaterThan(0);
        expect(reason.en.length).toBeGreaterThan(0);
      }
      expect(z.hectaresByDay).toHaveLength(s.days.dates.length);
      expect(z.deepestCmByDay).toHaveLength(s.days.dates.length);
      expect(z.mosquitoByWeek).toHaveLength(s.weeks.length);
    }
  });

  it("ranks zones 1 to 64 with every high zone above every medium one", () => {
    const ranks = s.zones.map((z) => z.priority.rank).sort((a, b) => a - b);
    expect(ranks).toEqual(Array.from({ length: 64 }, (_, i) => i + 1));
    const order = [...s.zones].sort((a, b) => a.priority.rank - b.priority.rank);
    const value = { high: 3, medium: 2, low: 1, none: 0 } as const;
    for (let i = 1; i < order.length; i++) {
      expect(value[order[i - 1].alert.level]).toBeGreaterThanOrEqual(value[order[i].alert.level]);
      if (order[i - 1].alert.level === order[i].alert.level) {
        expect(order[i - 1].priority.score).toBeGreaterThanOrEqual(order[i].priority.score);
      }
    }
  });

  it("names zones A1 to H8 and gives each its district and bounds", () => {
    expect(s.zones.find((z) => z.id === "A1")).toBeDefined();
    expect(s.zones.find((z) => z.id === "H8")).toBeDefined();
    for (const z of s.zones) {
      expect(z.bounds.north).toBeGreaterThan(z.bounds.south);
      expect(z.bounds.east).toBeGreaterThan(z.bounds.west);
      expect(["Piura", "Castilla", "Veintiséis de Octubre", null]).toContain(z.district);
    }
  });

  it("draws every layer as one character per cell", () => {
    expect(s.layers.today.water).toHaveLength(135 * 135);
    expect(s.layers.today.mosquito).toHaveLength(135 * 135);
    expect(s.layers.today.water).toMatch(/^[0-9r]+$/);
    expect(s.layers.weeks).toHaveLength(s.weeks.length);
    for (const week of s.layers.weeks) {
      expect(decompressLayer(week.water)).toHaveLength(135 * 135);
      expect(decompressLayer(week.mosquito)).toHaveLength(135 * 135);
    }
    // river cells are the same in every layer
    const river = (layer: string) => [...layer].map((c) => c === "r");
    expect(river(decompressLayer(s.layers.weeks[0].water))).toEqual(river(s.layers.today.mosquito));
  });

  it("gives every report a status, and a judged report what the model said", () => {
    expect(s.reports).toHaveLength(35);
    for (const r of s.reports) {
      expect(["in_doubt", "expired", "confirmed", "not_verified"]).toContain(r.status);
      if (r.judged) {
        expect(r.aloneCm).not.toBeNull();
        expect(r.modelSaidCm).not.toBeNull();
      }
    }
  });

  it("writes place names in title case and keeps SENATI, UTP, UNP and UDEP in capitals", () => {
    const names = s.zones.flatMap((z) => z.exposedPlaces.map((p) => p.name));
    expect(names.some((n) => /SENATI/.test(n))).toBe(true);
    for (const n of names) {
      expect(n).not.toMatch(/\b(Senati|Utp|Unp|Udep)\b/);
      // a name in capitals is only a school number or one of the acronyms; every other name is in title case
      if (n === n.toUpperCase()) expect(n).toMatch(/^(\d+|SENATI|UTP|UNP|UDEP)$/);
    }
  });

  it("lists the 8 pumps, with the assumed flows marked", () => {
    expect(s.pumps).toHaveLength(8);
    expect(s.pumps.filter((p) => p.assumed).length).toBeGreaterThan(0);
    expect(s.pumps.find((p) => p.id === "sare-el-chilcal")?.assumed).toBe(false);
  });

  it("records how the calculation went", () => {
    expect(s.calculation).toMatchObject({ by: "calc", reportsTotal: 35, reportsApplied: 35, weather: "backup" });
    expect(s.calculation.seconds).toBeGreaterThan(0);
  });
});