// Starts the server for the browser scenarios: a data folder seeded from the shared baseline, and the real Next.js server on port 3101.
// Playwright runs this as its web server and stops it at the end.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ensureBaseline, seedDataDir } from "../tests/helpers/baseline";
import { ensureBuild, startServer } from "../tests/helpers/server";

export const E2E_PORT = 3101;

async function main(): Promise<void> {
  ensureBuild();
  const baseline = await ensureBaseline();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wavecudo-e2e-"));
  seedDataDir(baseline, dataDir);
  const server = await startServer({ dataDir, port: E2E_PORT });
  console.log(`e2e server ready at ${server.url} with ${dataDir}`);
  const stop = async (): Promise<void> => {
    await server.stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(0);
  };
  process.on("SIGINT", () => void stop());
  process.on("SIGTERM", () => void stop());
  // stay alive until Playwright stops this process
  setInterval(() => undefined, 1 << 30);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
