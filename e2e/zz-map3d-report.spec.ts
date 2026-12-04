// A report sent while the 3D map is open: the map simulates the season again and flashes the reports list.
import { expect, test } from "@playwright/test";
import { loadSummary, openPage, stubOutside } from "./helpers";

test("a new report posted during the page's life triggers a new simulation", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "one real simulation round is enough");
  test.setTimeout(420_000);
  await stubOutside(page);
  const summary = await loadSummary(request);
  await openPage(page, "/map3d?engine=cpu", "en");
  await expect(page.getByTestId("map3d-page")).toHaveAttribute("data-state", "ready", { timeout: 150_000 });
  const reports = page.getByTestId("side-reports");
  await expect(reports).toHaveAttribute("data-generation", "0");
  const before = Number(/\((\d+)\)/.exec((await reports.locator("h3").textContent()) ?? "")![1]);
  const zone = summary.zones.find((z) => z.reportIds.length === 0 && z.priority.rank > 30)!;
  const sent = await request.post("/api/reports", {
    data: { type: "charco", lat: zone.center.lat, lon: zone.center.lon, depth_cm: 35, date: summary.today, note: "Prueba del mapa 3D" },
  });
  expect(sent.status()).toBe(201);
  // the map checks every 15 s (the other tab's message makes it check at once)
  await expect(reports).toHaveAttribute("data-generation", "1", { timeout: 240_000 });
  await expect(reports.locator("h3")).toContainText(`(${before + 1})`);
  await expect(page.getByTestId("map3d-page")).toHaveAttribute("data-state", "ready");
});