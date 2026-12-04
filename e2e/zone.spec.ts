// My zone: the alert, the steps, the layers, the markers with their texts, the reports and the figures that come from Minsa.
import { expect, test } from "@playwright/test";
import { loadSummary, mapReady, openPage, stubOutside, watchErrors } from "./helpers";

test.beforeEach(async ({ page }) => {
  await stubOutside(page);
});

test("my zone shows the alert, the steps, the layers and the markers with their texts", async ({ page, request }) => {
  const summary = await loadSummary(request);
  const zone = summary.zones.find((z) => z.id === "C4")!;
  const errors = watchErrors(page);
  await openPage(page, "/zone?z=c4", "en");

  await expect(page.getByTestId("poster")).toHaveAttribute("data-level", zone.alert.level);
  await expect(page.getByTestId("poster-level")).toHaveText(zone.alert.level.toUpperCase());
  await expect(page.getByTestId("poster-date")).toContainText(String(Number(zone.alert.peakDate!.slice(8, 10))));
  await expect(page.getByTestId("poster-sentence")).toContainText("Many mosquitoes will hatch here");

  // steps: before peak - 3 days, repellent, fever, then the ones that apply, then "Report what you see"
  const steps = page.getByTestId("todo-steps");
  await expect(steps).toContainText("Before December");
  await expect(steps).toContainText("Empty, scrub and cover containers");
  await expect(steps).toContainText("Use repellent and a bed net");
  await expect(steps).toContainText("go to the health center and do not self-medicate");
  if (zone.deepestCmToday >= 10) await expect(steps).toContainText("Do not walk through the water");
  await expect(steps).toContainText("Report what you see");

  // layers: mosquitoes first only when the level is low or higher and today's deepest is under 10 cm
  const water = page.getByTestId("layer-water");
  const mosquito = page.getByTestId("layer-mosquito");
  await expect(zone.deepestCmToday < 10 ? mosquito : water).toHaveAttribute("aria-pressed", "true");
  await mosquito.click();
  await expect(mosquito).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("map-legend")).toContainText("Mosquitoes");
  await water.click();
  await expect(page.getByTestId("map-legend")).toContainText("Water in the street");

  // markers show their text when tapped
  await mapReady(page, "zone-map");
  const marker = page.locator('[data-testid^="marker-"]').first();
  await expect(marker).toBeVisible();
  await marker.click();
  await expect(page.locator(".leaflet-popup-content")).toBeVisible();
  await expect(page.locator(".leaflet-popup-content")).not.toBeEmpty();

  // the places with many people, with water or mosquitoes nearby
  await expect(page.getByTestId("places-list")).toContainText(zone.exposedPlaces[0].name);

  // how sure, and dengue in the district from Minsa
  const m = summary.measurement;
  await expect(page.getByTestId("how-sure")).toContainText(`${m.hitsAlone} right on its own and ${m.hitsWithReports} with the earlier reports`);
  const district = summary.dengue!.districts.find((d) => d.name === zone.district)!;
  await expect(page.getByTestId("dengue-district")).toContainText(`Dengue in the ${district.name} district`);
  await expect(page.getByTestId("dengue-district")).toContainText("Minsa marks districts above 30 in red");
  await expect(page.getByTestId("dengue-district")).toContainText("Official data stops at the district");

  await expect(page.getByTestId("report-here")).toHaveAttribute("href", "/report?z=C4");
  expect(errors).toEqual([]);
});

test("a zone with no alert asks only for the weekly check, and an unknown zone offers the list", async ({ page, request }) => {
  const summary = await loadSummary(request);
  const quiet = summary.zones.find((z) => z.alert.level === "none" && z.deepestCmToday < 10)!;
  await openPage(page, `/zone?z=${quiet.id}`, "en");
  await expect(page.getByTestId("poster")).toHaveAttribute("data-level", "none");
  await expect(page.getByTestId("poster-date")).toHaveCount(0);
  const steps = page.getByTestId("todo-steps");
  await expect(steps).toContainText("Once a week");
  await expect(steps).not.toContainText("Empty, scrub and cover containers");

  await openPage(page, "/zone?z=Z9", "en");
  await expect(page.getByRole("heading", { name: "Choose your zone" })).toBeVisible();
  await page.getByRole("link", { name: "A1" }).click();
  await expect(page).toHaveURL(/zone\?z=A1/);
});

test("the reports of the zone show their status, the model's depth and the source", async ({ page, request }) => {
  const summary = await loadSummary(request);
  const withReports = summary.zones.filter((z) => z.reportIds.length >= 2).sort((a, b) => b.reportIds.length - a.reportIds.length)[0];
  await openPage(page, `/zone?z=${withReports.id}`, "en");
  const items = page.getByTestId("report-item");
  await expect(items.first()).toBeVisible();
  expect(await items.count()).toBeLessThanOrEqual(8);
  for (const status of ["Confirmed", "Not verified", "In doubt", "No longer shows today"]) {
    const wanted = summary.reports.filter((r) => r.zone === withReports.id).slice(0, 8);
    const key = { Confirmed: "confirmed", "Not verified": "not_verified", "In doubt": "in_doubt", "No longer shows today": "expired" }[status]!;
    if (wanted.some((r) => r.status === key)) await expect(items.filter({ hasText: status }).first()).toBeVisible();
  }
  await expect(page.getByTestId("reports-list")).toContainText("the model said");
  // other scenarios send reports without a link, so the source link is checked when one of the shown reports has it
  const shown = summary.reports.filter((r) => r.zone === withReports.id).slice(0, 8);
  if (shown.some((r) => r.sourceUrl)) {
    await expect(page.getByTestId("reports-list").getByRole("link", { name: "source" }).first()).toHaveAttribute("href", /^https?:\/\//);
  }
});

test("share copies the link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openPage(page, "/zone?z=C4", "en");
  await page.evaluate(() => {
    // the phone's share sheet is not there in the test browser: the page falls back to copying the link
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
  });
  await page.getByTestId("share").click();
  await expect(page.getByTestId("share")).toContainText("Link copied ✓");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/zone\?z=C4$/);
});
