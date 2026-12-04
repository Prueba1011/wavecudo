// Runs one full calculation (with the 2023 replay) before the tests and shares its data folder with them.
import type { TestProject } from "vitest/node";
import { makeDataDir, removeDir, runCalc } from "./helpers/calc";

declare module "vitest" {
  export interface ProvidedContext {
    baselineDir: string;
  }
}

export default async function setup(project: TestProject): Promise<() => void> {
  const dir = makeDataDir("wavecudo-baseline-");
  const result = await runCalc(dir);
  if (result.code !== 0) {
    removeDir(dir);
    throw new Error(`The baseline calculation failed (exit ${result.code}):\n${result.stderr}\n${result.stdout}`);
  }
  project.provide("baselineDir", dir);
  return () => removeDir(dir);
}