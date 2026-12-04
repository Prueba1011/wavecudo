// Property test: random sequences of reports (water, dried, containers, approximate, even outside the block) never break the
// mass balance and never make a depth negative. Each case is a full calculation, so there are few of them and they run together.
import fc from "fast-check";
import { describe, expect, inject, it } from "vitest";
import { copyReplay, makeDataDir, readSummaryFile, removeDir, report, runCalc, writeReports } from "./helpers/calc";
import type { ContainerKind, Report } from "../src/model/types";

const CASES = 6;

const reportArb = fc.record({
  kind: fc.constantFrom<Report["type"]>("water", "dried", "containers"),
  lat: fc.double({ min: -5.2055, max: -5.1681, noNaN: true }),
  lon: fc.double({ min: -80.6538, max: -80.6164, noNaN: true }),
  outside: fc.boolean(),
  dayOffset: fc.integer({ min: 0, max: 107 }),
  depth: fc.integer({ min: 1, max: 200 }),
  approx: fc.boolean(),
  tapped: fc.array(fc.constantFrom<ContainerKind>("bucket", "tire", "tank", "other"), { minLength: 1, maxLength: 4 }),
});

type Sample = (typeof reportArb extends fc.Arbitrary<infer T> ? T : never)[];

function toReports(sequence: Sample): Report[] {
  return sequence.map((r, i) => {
    const date = new Date(Date.UTC(2026, 8, 2) + r.dayOffset * 86_400_000).toISOString().slice(0, 10);
    return report({
      id: `prop-${i}`,
      type: r.kind,
      lat: r.outside ? -5.25 : r.lat,
      lon: r.outside ? -80.7 : r.lon,
      date,
      depthCm: r.kind === "water" ? r.depth : null,
      containers: r.kind === "containers" ? r.tapped : [],
      approxLocation: r.approx,
      receivedAt: `${date}T${String(8 + (i % 12)).padStart(2, "0")}:00:00-0500`,
    });
  });
}

describe("random sequences of reports", () => {
  it(`keep the balance below 0.1 % and every depth at 0 or more (${CASES} sequences)`, async () => {
    const sequences = fc.sample(fc.array(reportArb, { minLength: 3, maxLength: 25 }), { numRuns: CASES, seed: 20261203 });
    const baseline = inject("baselineDir");
    const outcomes = await Promise.all(
      sequences.map(async (sequence) => {
        const dir = makeDataDir("wavecudo-prop-");
        try {
          copyReplay(baseline, dir);
          writeReports(dir, toReports(sequence));
          const result = await runCalc(dir);
          return { result, summary: result.code === 0 ? readSummaryFile(dir) : null };
        } finally {
          removeDir(dir);
        }
      }),
    );
    for (const { result, summary } of outcomes) {
      expect(result.code, result.stderr).toBe(0);
      expect(summary!.calculation.worstBalanceError).toBeLessThan(0.001);
      for (const z of summary!.zones) for (const v of [...z.deepestCmByDay, ...z.hectaresByDay]) expect(v).toBeGreaterThanOrEqual(0);
    }
  });
});