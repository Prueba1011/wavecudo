// The 2023 replay is computed once, stored, and read afterwards. `--2023` redoes it.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { makeDataDir, readSummaryFile, removeDir, runCalc } from "./helpers/calc";
import type { Replay2023 } from "../src/model/types";

let dir: string;
let stored: Replay2023;
const MARKER = "stored-before-this-run";

beforeAll(() => {
  dir = makeDataDir("wavecudo-replay-");
  stored = JSON.parse(fs.readFileSync(path.join(inject("baselineDir"), "replay-2023.json"), "utf8")) as Replay2023;
  fs.writeFileSync(path.join(dir, "replay-2023.json"), JSON.stringify({ ...stored, computedAt: MARKER }));
});
afterAll(() => removeDir(dir));

describe("the stored 2023 result", () => {
  it("is read, not redone, by a normal run", async () => {
    const result = await runCalc(dir);
    expect(result.code).toBe(0);
    expect(result.stdout).not.toContain("with the 2023 replay");
    expect(readSummaryFile(dir).replay2023?.computedAt).toBe(MARKER);
  });

  it("is redone by --2023 and gives the same numbers", async () => {
    const result = await runCalc(dir, ["--2023"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("with the 2023 replay");
    const redone = readSummaryFile(dir).replay2023!;
    expect(redone.computedAt).not.toBe(MARKER);
    expect({ ...redone, computedAt: "" }).toEqual({ ...stored, computedAt: "" });
  });
});