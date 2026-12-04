// Starts the real Next.js server on a free port, with its own data folder, for the HTTP tests and the browser scenarios.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { ROOT } from "./calc";

export interface TestServer {
  url: string;
  dataDir: string;
  stop: () => Promise<void>;
  /** Everything the server printed so far. */
  log: () => string;
}

export async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = (server.address() as net.AddressInfo).port;
      server.close(() => resolve(port));
    });
  });
}

/** Builds the app when the build is missing or older than the code. The build is shared by all tests. */
export function ensureBuild(): void {
  const stamp = path.join(ROOT, ".next", "BUILD_ID");
  let built = 0;
  try {
    built = fs.statSync(stamp).mtimeMs;
  } catch {
    built = 0;
  }
  let newest = 0;
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else newest = Math.max(newest, fs.statSync(p).mtimeMs);
    }
  };
  walk(path.join(ROOT, "src"));
  for (const f of ["package.json", "next.config.ts", "tsconfig.json"]) newest = Math.max(newest, fs.statSync(path.join(ROOT, f)).mtimeMs);
  if (built > newest) return;
  const result = spawnSync("npm run build", { cwd: ROOT, shell: true, encoding: "utf8", env: { ...process.env, WAVECUDO_OFFLINE: "1" } });
  if (result.status !== 0) throw new Error(`npm run build failed:\n${result.stdout}\n${result.stderr}`);
}

function killTree(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (!child.pid || child.exitCode !== null) return resolve();
    child.once("exit", () => resolve());
    if (process.platform === "win32") spawnSync(`taskkill /pid ${child.pid} /T /F`, { shell: true });
    else child.kill("SIGKILL");
    setTimeout(resolve, 5000);
  });
}

export async function startServer(options: { dataDir: string; port?: number; env?: Record<string, string> }): Promise<TestServer> {
  const port = options.port ?? (await freePort());
  let output = "";
  const child = spawn(process.execPath, [path.join(ROOT, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_OPTIONS: "--use-system-ca",
      DATA_DIR: options.dataDir,
      WAVECUDO_TODAY: "2026-12-03",
      WAVECUDO_OFFLINE: "1",
      TEAM_KEY: "test-team-key",
      // behind a proxy in the tests, so a request can pretend to come from outside the machine (x-forwarded-for)
      TRUST_PROXY: "true",
      ...options.env,
    },
  });
  child.stdout?.on("data", (c) => (output += String(c)));
  child.stderr?.on("data", (c) => (output += String(c)));
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 90_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`The server stopped at start:\n${output}`);
    try {
      const response = await fetch(`${url}/api/status`, { signal: AbortSignal.timeout(3000) });
      if (response.ok) break;
    } catch {
      // not ready yet
    }
    if (Date.now() > deadline) {
      await killTree(child);
      throw new Error(`The server did not answer in 90 s:\n${output}`);
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return { url, dataDir: options.dataDir, stop: () => killTree(child), log: () => output };
}
