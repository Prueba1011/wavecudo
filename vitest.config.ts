import { defineConfig } from "vitest/config";
import path from "node:path";

// Behavior tests only (see .kiro/steering/testing.md). The calculation runs once per test file group
// and takes 30 to 40 s, so timeouts are long and files run one after the other.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    environment: "node",
    testTimeout: 300_000,
    hookTimeout: 300_000,
    pool: "forks",
    fileParallelism: false,
    passWithNoTests: true,
  },
});