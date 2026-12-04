// The calculation of 3 December 2026 with the stored weather, made once and kept in .cache/ until the code or the data changes.
// Every test that reads the summary shares it, and so do the browser scenarios.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ROOT, runCalc } from "./calc";

const CACHE = path.join(ROOT, ".cache");

/** A fingerprint of everything the calculation reads: the model, the server code it uses, the data files and the settings. */
function fingerprint(): string {
  const hash = crypto.createHash("sha1");
  const walk = (dir: string): void => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else {
        const st = fs.statSync(p);
        hash.update(`${path.relative(ROOT, p)}|${st.size}|${Math.round(st.mtimeMs)}\n`);
      }
    }
  };
  walk(path.join(ROOT, "src", "model"));
  // only the server files the calculation uses, so editing a route does not make the calculation run again
  for (const name of ["assets", "calculate", "data-dir", "env", "reports-store", "summary-store", "terrain-source", "weather"]) {
    const p = path.join(ROOT, "src", "server", `${name}.ts`);
    const st = fs.statSync(p);
    hash.update(`${name}|${st.size}|${Math.round(st.mtimeMs)}\n`);
  }
  const calc = fs.statSync(path.join(ROOT, "scripts", "calc.ts"));
  hash.update(`calc|${calc.size}|${Math.round(calc.mtimeMs)}\n`);
  walk(path.join(ROOT, "assets", "data"));
  hash.update(String(fs.statSync(path.join(ROOT, "package.json")).size));
  return hash.digest("hex").slice(0, 12);
}

/** The folder with the summary, the stored 2023 replay and the reports of the baseline calculation. */
export async function ensureBaseline(): Promise<string> {
  const dir = path.join(CACHE, `baseline-${fingerprint()}`);
  if (fs.existsSync(path.join(dir, "summary-b0_0.json")) && fs.existsSync(path.join(dir, "replay-2023.json"))) return dir;
  fs.mkdirSync(CACHE, { recursive: true });
  const work = `${dir}.work`;
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  const result = await runCalc(work);
  if (result.code !== 0) {
    fs.rmSync(work, { recursive: true, force: true });
    throw new Error(`The baseline calculation failed (exit ${result.code}):\n${result.stderr}\n${result.stdout}`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(work, dir);
  // older baselines are not needed any more
  for (const name of fs.readdirSync(CACHE)) {
    if (name.startsWith("baseline-") && path.join(CACHE, name) !== dir) fs.rmSync(path.join(CACHE, name), { recursive: true, force: true });
  }
  return dir;
}

/**
 * A data folder for a server: the baseline summary with a generation time of now, so the scheduler has nothing to run, plus the
 * stored 2023 replay. The baseline folder itself is never changed.
 */
export function seedDataDir(baseline: string, target: string): void {
  fs.mkdirSync(target, { recursive: true });
  const summary = JSON.parse(fs.readFileSync(path.join(baseline, "summary-b0_0.json"), "utf8"));
  summary.generatedAt = new Date().toISOString();
  fs.writeFileSync(path.join(target, "summary-b0_0.json"), JSON.stringify(summary));
  fs.copyFileSync(path.join(baseline, "replay-2023.json"), path.join(target, "replay-2023.json"));
  fs.copyFileSync(path.join(baseline, "reports.jsonl"), path.join(target, "reports.jsonl"));
  const weather = path.join(baseline, "weather-now.json");
  if (fs.existsSync(weather)) fs.copyFileSync(weather, path.join(target, "weather-now.json"));
}
