import { defineConfig, devices } from "@playwright/test";

const PORT = 3101;

// Phone (375 x 812, Android Chrome) and desktop (1366 x 900). The camera is a fake stream; the location is set by each scenario.
export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.spec.ts",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
    permissions: ["camera", "geolocation"],
    locale: "es-PE",
  },
  projects: [
    { name: "phone", testIgnore: /map3d-gpu/, use: { ...devices["Pixel 5"], viewport: { width: 375, height: 812 } } },
    { name: "desktop", testIgnore: /map3d-gpu/, use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } } },
    // A Chromium with WebGPU switched on, for the GPU-versus-CPU scenario. It is skipped, with a message, when the machine has no GPU adapter.
    {
      name: "webgpu",
      testMatch: /map3d-gpu\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1366, height: 900 },
        launchOptions: { args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist"] },
      },
    },
  ],
  webServer: {
    command: "node node_modules/tsx/dist/cli.mjs e2e/start-server.ts",
    url: `http://127.0.0.1:${PORT}/api/status`,
    timeout: 600_000,
    // With E2E_DEV=1 a `next dev` server already running on this port is reused (npm run e2e:dev-server); otherwise Playwright starts the production server
    reuseExistingServer: process.env.E2E_DEV === "1",
    stdout: "pipe",
  },
});
