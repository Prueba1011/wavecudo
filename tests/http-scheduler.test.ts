// The scheduler through a real server: when it starts a calculation and when it leaves the summary alone.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, inject, it } from "vitest";
import { seedDataDir } from "./helpers/baseline";
import { ensureBuild, startServer, type TestServer } from "./helpers/server";

interface Status {
  last: { by: string } | null;
  pending: { reason: string } | null;
  running: { by: string } | null;
}

async function status(server: TestServer): Promise<Status> {
  return (await (await fetch(`${server.url}/api/status`)).json()) as Status;
}

async function waitFor<T>(read: () => Promise<T | null | false>, seconds: number): Promise<T> {
  const until = Date.now() + seconds * 1000;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > until) throw new Error("timeout");
    await new Promise((r) => setTimeout(r, 500));
  }
}

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "wavecudo-sched-"));
}

/** Changes the generation time of the seeded summary. */
function ageSummary(dir: string, generatedAt: string): void {
  const file = path.join(dir, "summary-b0_0.json");
  const s = JSON.parse(fs.readFileSync(file, "utf8"));
  s.generatedAt = generatedAt;
  fs.writeFileSync(file, JSON.stringify(s));
}

async function withServer(prepare: (dir: string) => void, test: (server: TestServer, dir: string) => Promise<void>): Promise<void> {
  ensureBuild();
  const dir = tempDir();
  prepare(dir);
  const server = await startServer({ dataDir: dir });
  try {
    await test(server, dir);
  } finally {
    await server.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe("the scheduler", () => {
  it("leaves a fresh summary alone", async () => {
    await withServer(
      (dir) => seedDataDir(inject("baselineDir"), dir),
      async (server) => {
        await new Promise((r) => setTimeout(r, 3000));
        const s = await status(server);
        expect(s.running).toBeNull();
        expect(s.pending).toBeNull();
      },
    );
  }, 300_000);

  it("calculates at once when there is no summary, and the summary appears", async () => {
    await withServer(
      () => undefined,
      async (server) => {
        expect((await fetch(`${server.url}/data/summary/b0_0`)).status).toBe(404);
        const running = await waitFor(async () => (await status(server)).running, 20);
        expect(running.by).toBe("scheduler");
        const done = await waitFor(async () => (await fetch(`${server.url}/data/summary/b0_0`)).status === 200, 280);
        expect(done).toBe(true);
        const after = await status(server);
        expect(after.last?.by).toBe("scheduler");
        expect(after.running).toBeNull();
      },
    );
  }, 400_000);

  it("calculates when the summary is from an earlier Lima date", async () => {
    await withServer(
      (dir) => {
        seedDataDir(inject("baselineDir"), dir);
        ageSummary(dir, "2026-12-02T15:00:00.000Z");
      },
      async (server) => {
        const running = await waitFor(async () => (await status(server)).running, 20);
        expect(running.by).toBe("scheduler");
      },
    );
  }, 120_000);

  it("calculates when the summary is more than 6 hours old", async () => {
    await withServer(
      (dir) => {
        seedDataDir(inject("baselineDir"), dir);
        ageSummary(dir, new Date(Date.now() - 7 * 3_600_000).toISOString());
      },
      async (server) => {
        const running = await waitFor(async () => (await status(server)).running, 20);
        expect(running.by).toBe("scheduler");
      },
    );
  }, 120_000);

  it("keeps the previous summary when a calculation fails", async () => {
    await withServer(
      (dir) => {
        seedDataDir(inject("baselineDir"), dir);
        ageSummary(dir, "2026-12-02T15:00:00.000Z");
        // the reports file cannot be read, so the calculation fails
        fs.writeFileSync(path.join(dir, "reports.jsonl"), "this is not a report\n");
      },
      async (server, dir) => {
        const before = fs.readFileSync(path.join(dir, "summary-b0_0.json"), "utf8");
        // the calculation fails within a second, so the test waits for the failure it leaves behind and not for the run itself
        const failure = await waitFor(async () => {
          const s = (await (await fetch(`${server.url}/api/status`)).json()) as { last_failure: { message: string } | null };
          return s.last_failure;
        }, 60);
        expect(failure.message.length).toBeGreaterThan(5);
        expect(fs.readFileSync(path.join(dir, "summary-b0_0.json"), "utf8")).toBe(before);
      },
    );
  }, 200_000);
});
