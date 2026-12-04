// A development server for fixing browser scenarios fast: `next dev` on port 3101 with a data folder seeded from the shared baseline.
// A code change only needs a hot reload. Playwright reuses this server when E2E_DEV=1 is set:
//
//   npm run e2e:dev-server          (leave it running in its own terminal)
//   E2E_DEV=1 npx playwright test e2e/home.spec.ts --project=desktop --grep "<test name>"
//
// Stop it with Ctrl+C when the spec's tests are done. The full run (`npm run test:e2e`) uses the production build and its own server.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ensureBaseline, seedDataDir } from "../tests/helpers/baseline";
import { ROOT } from "../tests/helpers/calc";

const PORT = 3101;

async function main(): Promise<void> {
  const baseline = await ensureBaseline();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wavecudo-e2e-dev-"));
  seedDataDir(baseline, dataDir);
  spawnSync("npm run build:worker", { cwd: ROOT, shell: true, stdio: "inherit" });
  const child = spawn(process.execPath, [path.join(ROOT, "node_modules", "next", "dist", "bin", "next"), "dev", "-p", String(PORT), "-H", "127.0.0.1"], {
    cwd: ROOT,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_OPTIONS: "--use-system-ca",
      DATA_DIR: dataDir,
      WAVECUDO_TODAY: "2026-12-03",
      WAVECUDO_OFFLINE: "1",
      TEAM_KEY: "test-team-key",
      TRUST_PROXY: "true",
    },
  });
  const stop = (): void => {
    if (process.platform === "win32" && child.pid) spawnSync(`taskkill /pid ${child.pid} /T /F`, { shell: true });
    else child.kill("SIGKILL");
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  child.on("exit", () => {
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(0);
  });
  console.log(`dev server for the browser scenarios on http://127.0.0.1:${PORT} (data in ${dataDir})`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
