// GPU against CPU on `?test`: the largest end-of-day depth difference is 2 mm or less, no zone has another level,
// the hit counts are equal and both balances are below 0.1 %. Skipped, with a message, when the browser has no GPU adapter.
import { expect, test } from "@playwright/test";
import { openPage, stubOutside, watchErrors } from "./helpers";

// A software WebGPU (the test browser without a real GPU) needs about 25 minutes for this run, so the scenario runs only on request: E2E_GPU=1, in a browser with a hardware adapter.
test.skip(process.env.E2E_GPU !== "1", "The GPU scenario runs only with E2E_GPU=1, on a machine with a real GPU. The manual ?test check covers it. The CPU scenarios cover the page.");

test("the GPU and the CPU agree on depths, levels, hits and balance", async ({ page }) => {
  test.setTimeout(600_000);
  await stubOutside(page);
  await page.goto("/");
  const adapter = await page.evaluate(async () => {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    return gpu ? Boolean(await gpu.requestAdapter()) : false;
  });
  test.skip(!adapter, "This browser has no WebGPU adapter, so the GPU scenario is skipped. The CPU scenarios cover the page.");
  const errors = watchErrors(page);
  await openPage(page, "/map3d?test", "en");
  await expect(page.getByTestId("map3d-page")).toHaveAttribute("data-state", "ready", { timeout: 540_000 });
  await expect(page.getByTestId("map3d-page")).toHaveAttribute("data-engine", "gpu");
  await expect(page.getByTestId("engine-label")).toContainText("WebGPU");
  const box = page.getByTestId("comparison");
  await expect(box).toBeVisible();
  await expect(page.getByTestId("cmp-depth")).toHaveAttribute("data-agrees", "true");
  await expect(page.getByTestId("cmp-levels")).toHaveAttribute("data-agrees", "true");
  await expect(page.getByTestId("cmp-hits")).toHaveAttribute("data-agrees", "true");
  await expect(page.getByTestId("cmp-balance")).toHaveAttribute("data-agrees", "true");
  expect(errors).toEqual([]);
});