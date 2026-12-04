// Home: the alert, the two waves, the map, the play timeline, the zone card, the address search and the GPS.
import { expect, test } from "@playwright/test";
import { FAR_AWAY, PLAZA, loadSummary, mapReady, openPage, stubOutside, watchErrors, zoneContaining } from "./helpers";

test.beforeEach(async ({ page }) => {
  await stubOutside(page);
});

test("home loads the alert, the two waves and the map", async ({ page, request }) => {
  const summary = await loadSummary(request);
  const errors = watchErrors(page);
  await openPage(page, "/", "en");

  const level = summary.zones.some((z) => z.alert.level === "high") ? "high" : summary.zones.some((z) => z.alert.level === "medium") ? "medium" : "low";
  await expect(page.getByTestId("poster")).toHaveAttribute("data-level", level);
  await expect(page.getByTestId("poster-level")).toHaveText(level.toUpperCase());
  await expect(page.getByText("CITYWIDE MOSQUITO ALERT")).toBeVisible();

  // the date of the mosquito peak as a giant number, and the sentence with the zone counts
  const peakDay = String(Number(summary.forecast.mosquitoPeak!.slice(8, 10)));
  await expect(page.getByTestId("poster-date")).toContainText(peakDay);
  const high = summary.zones.filter((z) => z.alert.level === "high").length;
  const medium = summary.zones.filter((z) => z.alert.level === "medium").length;
  await expect(page.getByTestId("poster-sentence")).toContainText(`Many mosquitoes will hatch in ${high} zones, and quite a few in ${medium} more.`);
  await expect(page.getByTestId("poster-sentence")).toContainText("Mosquitoes born from the storm water peak around");

  // three columns and one chart
  const columns = page.getByTestId("three-columns");
  await expect(columns).toContainText("Water");
  await expect(columns).toContainText("Mosquitoes");
  await expect(columns).toContainText("Cases");
  await expect(columns).toContainText(`${summary.rain.storm!.mm} mm`);
  await expect(page.getByTestId("two-waves-chart")).toBeVisible();

  await mapReady(page, "home-map");
  await expect(page.getByTestId("area-line")).toContainText(`${summary.grid.zoneCount} zones`);
  await expect(page.getByTestId("figure-caption")).toContainText(`the ${summary.grid.zoneCount} zones, mosquito alert in 2 weeks`);
  expect(errors).toEqual([]);
});

test("the cases line of the chart shows only when the date falls inside the chart", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openPage(page, "/", "en");
  const inside = summary.forecast.casesStart !== null && summary.forecast.casesStart <= summary.days.dates.at(-1)!;
  const legend = page.locator(".chart-legend");
  await expect(legend).toContainText("water in the street".slice(0, 5), { ignoreCase: true });
  if (inside) await expect(legend).toContainText("cases start");
  else await expect(legend).not.toContainText("cases start");
});

test("play walks the weeks and stops at the alert", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openPage(page, "/", "en");
  await mapReady(page, "home-map");
  const label = page.getByTestId("week-label");
  await expect(label).toContainText("Alert: next 2 weeks");
  await page.getByTestId("play-button").click();
  // starts at the first visible week and moves one week at a time
  await expect(label).toContainText(`Week ${summary.weeks[0].week}`);
  await expect(page.getByTestId("figure-caption")).toContainText(`week ${summary.weeks[0].week}`);
  await expect(label).toContainText(`Week ${summary.weeks[1].week}`, { timeout: 5000 });
  const current = summary.weeks.find((w) => w.current)!;
  await expect(label).toContainText(`Week ${current.week}`, { timeout: 15_000 });
  await expect(label).toContainText("this week");
  // stops at the alert, and stays there
  await expect(label).toContainText("Alert: next 2 weeks", { timeout: 20_000 });
  await page.waitForTimeout(2500);
  await expect(label).toContainText("Alert: next 2 weeks");
  await expect(page.getByTestId("play-button")).toHaveAttribute("aria-label", "Play");
});

test("tapping a zone opens its card, and tapping outside the block says only the block is modeled", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openPage(page, "/", "en");
  await mapReady(page, "home-map");
  const map = page.getByTestId("home-map");
  await map.scrollIntoViewIfNeeded();
  const box = (await map.boundingBox())!;
  await map.click({ position: { x: box.width / 2, y: box.height / 2 } });
  const card = page.getByTestId("zone-card");
  await expect(card).toBeVisible();
  const title = (await card.getByRole("heading", { level: 3 }).innerText()).replace("Zone ", "");
  const zone = summary.zones.find((z) => z.id === title)!;
  expect(zone).toBeDefined();
  await expect(page.getByTestId("zone-card-level")).toHaveText(zone.alert.level === "high" ? "High" : zone.alert.level === "medium" ? "Medium" : zone.alert.level === "low" ? "Low" : "None");
  await expect(page.getByTestId("zone-card-sentence")).toContainText(zone.priority.action.en);
  await expect(card.getByTestId("mini-chart")).toBeVisible();
  await expect(card.getByRole("link", { name: "Report here" })).toHaveAttribute("href", `/report?z=${zone.id}`);
  await expect(card.getByRole("link", { name: "See my zone" })).toHaveAttribute("href", `/zone?z=${zone.id}`);

  // a tap in the corner of the map is outside the modeled block
  // the corner of the map is outside the block (the map keeps a margin around it), and the card does not reach it
  // and marks the neighboring block, offering to ask for it
  await map.click({ position: { x: 3, y: 3 } });
  await expect(page.getByTestId("block-request")).toBeVisible();
  await expect(page.getByTestId("ask-area")).toHaveText("Ask for this area");
});

test("the address search lists only places inside the zones, and choosing one opens its zone", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openPage(page, "/", "en");
  await mapReady(page, "home-map");

  await page.getByLabel("Address or place in Piura").fill("Pl");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByTestId("search-message")).toHaveText("Type at least 3 letters.");

  await page.getByLabel("Address or place in Piura").fill("Plaza de Armas");
  await page.getByRole("button", { name: "Search" }).click();
  const results = page.getByTestId("search-results").getByRole("button");
  await expect(results).toHaveCount(1);
  const expected = zoneContaining(summary, PLAZA.lat, PLAZA.lon)!;
  await expect(results.first()).toContainText(expected.id);
  await results.first().click();
  await expect(page.getByTestId("zone-card")).toContainText(`Zone ${expected.id}`);
});

test("my location chooses the zone, and a location outside the block says so", async ({ page, context, request }) => {
  const summary = await loadSummary(request);
  await openPage(page, "/", "en");
  await mapReady(page, "home-map");
  await context.setGeolocation({ latitude: PLAZA.lat, longitude: PLAZA.lon });
  await page.getByRole("button", { name: "Use my location" }).click();
  const expected = zoneContaining(summary, PLAZA.lat, PLAZA.lon)!;
  await expect(page.getByTestId("zone-card")).toContainText(`Zone ${expected.id}`);

  await context.setGeolocation({ latitude: FAR_AWAY.lat, longitude: FAR_AWAY.lon });
  await page.getByRole("button", { name: "Use my location" }).click();
  await expect(page.getByTestId("search-message")).toHaveText("Your location is outside the modeled area.");
});

test("the zone last opened in My zone opens its card on arrival", async ({ page, request }) => {
  const summary = await loadSummary(request);
  const zone = summary.zones[10];
  await openPage(page, `/zone?z=${zone.id}`, "en");
  await expect(page.getByRole("heading", { name: "What to do" })).toBeVisible();
  await openPage(page, "/", "en");
  await expect(page.getByTestId("zone-card")).toContainText(`Zone ${zone.id}`);
});

test("home shows the loading line, and after 8 seconds says to reload", async ({ page }) => {
  await page.route("**/data/summary/b0_0", async (route) => {
    await new Promise((r) => setTimeout(r, 9500));
    await route.continue();
  });
  await openPage(page, "/", "en");
  await expect(page.getByText("Loading…")).toBeVisible();
  await expect(page.getByText("If it takes more than half a minute, reload the page.")).toBeVisible({ timeout: 12_000 });
  await expect(page.getByTestId("poster")).toBeVisible({ timeout: 15_000 });
});
