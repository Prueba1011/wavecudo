// Makes (or reuses) the one calculation of 3 December 2026 and shares its data folder with the tests.
import type { TestProject } from "vitest/node";
import { ensureBaseline } from "./helpers/baseline";

declare module "vitest" {
  export interface ProvidedContext {
    baselineDir: string;
  }
}

export default async function setup(project: TestProject): Promise<void> {
  project.provide("baselineDir", await ensureBaseline());
}
