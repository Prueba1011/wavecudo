// The runtime reports file (reports.jsonl in the data folder, English keys).
// The first time it is needed it is created from the 35 news reports of assets/data/reports-seed.jsonl.
import fs from "node:fs";
import { dataPath, readJsonl, writeJsonl } from "./data-dir";
import { loadSeedReports } from "./assets";
import type { Report } from "../model/types";

function reportsPath(): string {
  return dataPath("reports.jsonl");
}

/** All reports. Creates the file from the seed on the first call. */
export function readReports(): Report[] {
  const file = reportsPath();
  if (!fs.existsSync(file)) {
    writeJsonl(file, loadSeedReports());
  }
  return readJsonl<Report>(file);
}

/** Appends one report. Rewrites the file atomically. */
export function appendReport(report: Report): void {
  const all = readReports();
  all.push(report);
  writeJsonl(reportsPath(), all);
}

export function writeAllReports(reports: Report[]): void {
  writeJsonl(reportsPath(), reports);
}
