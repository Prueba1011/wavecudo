// Helpers for the tests of the calculation. They drive `npm run calc` the way a person does and read the files it writes.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Report, Summary } from "../../src/model/types";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PINNED_TODAY = "2026-12-03";

export interface CalcResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** A fresh temporary data folder. */
export function makeDataDir(prefix = "wavecudo-test-"): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function removeDir(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}

/** Runs `npm run calc` against a data folder, offline, with today pinned. */
export function runCalc(dataDir: string, args: string[] = [], env: Record<string, string> = {}): Promise<CalcResult> {
  return new Promise((resolve, reject) => {
    // One command string: the arguments come from the tests themselves, never from outside.
    const command = ["npm", "run", "--silent", "calc", ...(args.length > 0 ? ["--", ...args] : [])].join(" ");
    const child = spawn(command, {
      cwd: ROOT,
      shell: true,
      env: {
        ...process.env,
        DATA_DIR: dataDir,
        WAVECUDO_TODAY: PINNED_TODAY,
        WAVECUDO_OFFLINE: "1",
        ...env,
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += String(chunk)));
    child.stderr.on("data", (chunk) => (stderr += String(chunk)));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? -1, stdout, stderr }));
  });
}

export function readSummaryFile(dataDir: string): Summary {
  return JSON.parse(fs.readFileSync(path.join(dataDir, "summary-b0_0.json"), "utf8")) as Summary;
}

export function summaryBytes(dataDir: string): number {
  return fs.statSync(path.join(dataDir, "summary-b0_0.json")).size;
}

/**
 * Copies the stored 2023 replay from one data folder to another, so a run does not redo it. With `marker`, the copy carries that
 * text as its `computedAt`, so a test can tell whether a later run read it or redid it.
 */
export function copyReplay(from: string, to: string, marker?: string): void {
  const text = fs.readFileSync(path.join(from, "replay-2023.json"), "utf8");
  const replay = JSON.parse(text) as Record<string, unknown>;
  if (marker) replay.computedAt = marker;
  fs.writeFileSync(path.join(to, "replay-2023.json"), JSON.stringify(replay));
}
export function writeReports(dataDir: string, reports: Report[]): void {
  fs.writeFileSync(path.join(dataDir, "reports.jsonl"), reports.map((r) => JSON.stringify(r)).join("\n") + "\n");
}

export function readReportsFile(dataDir: string): Report[] {
  return fs
    .readFileSync(path.join(dataDir, "reports.jsonl"), "utf8")
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Report);
}

/** A report with sensible defaults, for building test inputs. */
export function report(partial: Partial<Report> & Pick<Report, "id" | "type" | "lat" | "lon" | "date">): Report {
  return {
    receivedAt: `${partial.date}T12:00:00-0500`,
    origin: "map",
    depthCm: partial.type === "water" ? 30 : null,
    approxDepth: false,
    containers: [],
    photo: null,
    sourceUrl: null,
    note: "",
    precision: null,
    approxLocation: false,
    fromBrigade: false,
    ...partial,
  };
}