// Starts the server for the browser scenarios: a data folder seeded from the shared baseline, and the real Next.js server on port 3101.
// Playwright runs this as its web server and stops it at the end.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ensureBaseline, seedDataDir } from "../tests/helpers/baseline";
import { ensureBuild, startServer } from "../tests/helpers/server";
import { seedBlocksAndNews } from "./fixtures";

export const E2E_PORT = 3101;

async function main(): Promise<void> {
  ensureBuild();
  const baseline = await ensureBaseline();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wavecudo-e2e-"));
  seedDataDir(baseline, dataDir);
  seedBlocksAndNews(dataDir);
  // the news search is on, pointed to an address where nothing answers: the scenarios only read the candidates and the confirmations
  const server = await startServer({
    dataDir,
    port: E2E_PORT,
    env: { FIRECRAWL_API_KEY: "e2e-key", FIRECRAWL_API_URL: "http://127.0.0.1:9", MODEL_REQUESTED_AREAS: "false" },
  });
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
