// Mass balance, depths and failure handling of `npm run calc`, with the 35 news reports, the pumps and the persistence of reports.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { copyReplay, makeDataDir, readSummaryFile, removeDir, runCalc } from "./helpers/calc";
import type { Summary } from "../src/model/types";

let baseline: Summary;
beforeAll(() => {
  baseline = readSummaryFile(inject("baselineDir"));
});

describe("mass balance and depths", () => {
  it("keeps the worst daily error below 0.1 % with reports, persistence and pumps", () => {
    expect(baseline.calculation.reportsApplied).toBe(35);
    expect(baseline.pumps.some((p) => p.activeToday)).toBe(true);
    expect(baseline.calculation.worstBalanceError).toBeLessThan(0.001);
  });

  it("never shows a negative depth or area", () => {
    for (const z of baseline.zones) {
      for (const v of [...z.deepestCmByDay, ...z.hectaresByDay]) expect(v).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("a calculation that fails", () => {
  let dir: string;
  beforeAll(() => {
    dir = makeDataDir("wavecudo-fail-");
    const from = inject("baselineDir");
    fs.copyFileSync(path.join(from, "summary-b0_0.json"), path.join(dir, "summary-b0_0.json"));
    copyReplay(from, dir);
  });
  afterAll(() => removeDir(dir));

  it("keeps the previous summary", async () => {
    const before = fs.readFileSync(path.join(dir, "summary-b0_0.json"), "utf8");
    fs.writeFileSync(path.join(dir, "reports.jsonl"), "this is not a report\n");
    const result = await runCalc(dir);
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("calc failed");
    expect(fs.readFileSync(path.join(dir, "summary-b0_0.json"), "utf8")).toBe(before);
  });
});

describe("the --area option", () => {
  it("refuses a name that is not a block id, with a plain message (blocks themselves are tested in areas.test.ts)", async () => {
    const dir = makeDataDir("wavecudo-area-");
    try {
      const result = await runCalc(dir, ["--area", "plaza"]);
      expect(result.code).not.toBe(0);
      expect(result.stderr).toContain("Bloque no válido");
      expect(fs.existsSync(path.join(dir, "summary-plaza.json"))).toBe(false);
    } finally {
      removeDir(dir);
    }
  });
});