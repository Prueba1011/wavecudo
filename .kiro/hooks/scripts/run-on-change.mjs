// Runs a test command from a hook without looping.
//   node .kiro/hooks/scripts/run-on-change.mjs <name> -- <command...>
// - Skips (exit 0) when nothing under src/, tests/ or package.json changed since this hook last ran,
//   so a turn that only talks, or a retry with no edits, does not run the suite again.
// - After 3 failures in a row it stops handing the failure back (exit 0 with a note), so a test the agent
//   cannot fix does not keep the agent in a loop. Any change to the code resets the count.
// State lives in .kiro/hooks/.state/<name>.json (local, not committed).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { ROOT } from "./lib.mjs";

const MAX_FAILURES = 3;
const args = process.argv.slice(2);
const name = args[0];
const sep = args.indexOf("--");
const command = sep >= 0 ? args.slice(sep + 1).join(" ") : "";
if (!name || !command) {
  process.stderr.write("usage: run-on-change.mjs <name> -- <command>\n");
  process.exit(0);
}

// fingerprint of the code: path, size and modification time of every file in the watched places
function fingerprint() {
  const h = crypto.createHash("sha1");
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else { const st = fs.statSync(p); h.update(`${path.relative(ROOT, p)}|${st.size}|${st.mtimeMs}\n`); }
    }
  };
  for (const d of ["src", "tests", "e2e"]) walk(path.join(ROOT, d));
  for (const f of ["package.json", "package-lock.json"]) {
    try { const st = fs.statSync(path.join(ROOT, f)); h.update(`${f}|${st.size}|${st.mtimeMs}\n`); } catch {}
  }
  return h.digest("hex");
}

const stateDir = path.join(ROOT, ".kiro", "hooks", ".state");
const stateFile = path.join(stateDir, `${name}.json`);
let state = { fingerprint: null, failures: 0 };
try { state = { ...state, ...JSON.parse(fs.readFileSync(stateFile, "utf8")) }; } catch {}

const now = fingerprint();
if (now === state.fingerprint) {
  process.stdout.write(`${name}: no code changes since the last run; skipped.\n`);
  process.exit(0);
}

const r = spawnSync(command, { cwd: ROOT, shell: true, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const failed = r.status !== 0;
state = { fingerprint: now, failures: failed ? state.failures + 1 : 0 };
fs.mkdirSync(stateDir, { recursive: true });
fs.writeFileSync(stateFile, JSON.stringify(state) + "\n");

const tail = ((r.stdout || "") + (r.stderr || "")).split(/\r?\n/).slice(-60).join("\n");
if (!failed) {
  process.stdout.write(`${name}: passed.\n`);
  process.exit(0);
}
if (state.failures >= MAX_FAILURES) {
  process.stdout.write(`${name}: failed ${state.failures} times in a row; no longer handing it back automatically. Fix it by hand or ask the user.\n${tail}\n`);
  process.exit(0);
}
process.stderr.write(`${name}: failed (${state.failures} of ${MAX_FAILURES} before it stops retrying).\n${tail}\n`);
process.exit(1);
