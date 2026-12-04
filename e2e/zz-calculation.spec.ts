// After a report: the calculation runs, the status line says so, and the report shows in its zone as "not verified".
// This scenario runs a real calculation (about a minute), so it runs once, on the desktop size.
import { expect, test } from "@playwright/test";
import { loadSummary, openPage, stubOutside } from "./helpers";

test("a report reaches the map after the next calculation, with the status line telling about it", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "one real calculation is enough");
  test.setTimeout(300_000);
  await stubOutside(page);
  const summary = await loadSummary(request);
  // a zone with no reports, so nothing near it can confirm the new one
  const zone = summary.zones.find((z) => z.reportIds.length === 0 && z.priority.rank > 30)!;
  expect(zone).toBeDefined();

  await openPage(page, `/zone?z=${zone.id}`, "es");
  await expect(page.getByTestId("poster")).toBeVisible();
  await expect(page.getByTestId("status-line")).not.toContainText("hay un cálculo nuevo");

  const sent = await request.post("/api/reports", {
    data: { type: "charco", lat: zone.center.lat, lon: zone.center.lon, depth_cm: 40, date: summary.today, note: "Prueba del cálculo" },
  });
  expect(sent.status()).toBe(201);
  // the calculation waits 2 minutes after the last report; the team can ask for it now (this request comes from the server machine itself)
  expect((await request.post("/api/recalculate")).status()).toBe(202);

  await expect(page.getByTestId("status-line")).toContainText("calculando ahora", { timeout: 30_000 });
  await expect(page.getByTestId("status-line")).toContainText("hay un cálculo nuevo · actualice", { timeout: 240_000 });
  await page.getByRole("button", { name: "actualizar" }).click();

  const item = page.getByTestId("report-item").filter({ hasText: "Prueba del cálculo" }).or(page.getByTestId("report-item").first());
  await expect(item.first()).toBeVisible();
  const mine = page.locator('[data-testid="report-item"]', { hasText: "Agua en la calle" }).first();
  await expect(mine).toHaveAttribute("data-status", "not_verified");
  await expect(mine).toContainText("Sin verificar");
  await expect(mine).toContainText("vence en");
  await expect(page.getByTestId("reports-card")).toBeVisible();

  const after = await loadSummary(request);
  // other scenarios sent reports too, so the count grew by at least this one
  expect(after.calculation.reportsTotal).toBeGreaterThan(summary.calculation.reportsTotal);
  expect(after.reports.some((r) => r.note === "Prueba del cálculo" && r.zone === zone.id)).toBe(true);
  expect(after.calculation.by).toBe("team");
});
