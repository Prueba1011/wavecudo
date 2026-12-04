// The brigade page: the route as stops, the form at each stop, and the reports a stop sends (with the code, with the zone center when the GPS fails).
import { expect, test, type Page } from "@playwright/test";
import { loadSummary, openPage, stubOutside } from "./helpers";

test.beforeEach(async ({ page }) => {
  await stubOutside(page);
});

async function reports(page: Page): Promise<Record<string, unknown>[]> {
  return ((await (await page.request.get("/api/reports")).json()) as { reports: Record<string, unknown>[] }).reports;
}

async function brigadeCode(page: Page): Promise<string> {
  return ((await (await page.request.get("/api/brigade-code")).json()) as { code: string }).code;
}

test("an empty route offers a sample route of today's three highest-priority zones", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openPage(page, "/brigade", "en");
  await expect(page.getByTestId("sample-route")).toBeVisible();
  await page.getByTestId("open-sample").click();
  const top = [...summary.zones].sort((a, b) => a.priority.rank - b.priority.rank).slice(0, 3).map((z) => z.id);
  const stops = page.getByTestId("stop");
  await expect(stops).toHaveCount(3);
  for (let i = 0; i < 3; i++) await expect(stops.nth(i)).toHaveAttribute("data-zone", top[i]);
  await expect(page.getByTestId("date-warning")).toHaveCount(0);
  await expect(page.getByTestId("progress")).toContainText("0 of 3 stops done");
});

test("a route with another date warns, drops unknown zones, and every stop has its action and directions", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openPage(page, "/brigade?route=C4,E5,Z99&date=2026-12-10&brigade=Brigada%20Sur&c=00000000", "en");
  await expect(page.getByTestId("date-warning")).toContainText("Dec 10");
  await expect(page.getByText("These zones do not exist and were left out: Z99.")).toBeVisible();
  const stops = page.getByTestId("stop");
  await expect(stops).toHaveCount(2);
  const c4 = summary.zones.find((z) => z.id === "C4")!;
  await expect(stops.first()).toContainText(c4.priority.action.en);
  const directions = stops.first().getByRole("link", { name: "Directions" });
  await expect(directions).toHaveAttribute("href", `https://www.google.com/maps/dir/?api=1&destination=${c4.center.lat},${c4.center.lon}&travelmode=walking`);
});

test("a stop with the GPS inside the zone sends a water report and a containers report with the brigade code, then moves on", async ({ page, context, request }) => {
  const summary = await loadSummary(request);
  const c4 = summary.zones.find((z) => z.id === "C4")!;
  const code = await brigadeCode(page);
  const before = (await reports(page)).length;
  await context.setGeolocation({ latitude: c4.center.lat, longitude: c4.center.lon, accuracy: 15 });
  await openPage(page, `/brigade?route=C4,E5&date=${summary.today}&brigade=Brigada%20Norte&c=${code}`, "en");
  await page.getByTestId("open-stop-C4").click();

  const screen = page.getByTestId("stop-screen");
  await expect(screen).toContainText("Stop 1 of 2: zone C4");
  await expect(page.getByTestId("here")).toContainText(c4.priority.action.en);
  await expect(page.getByTestId("here")).toContainText(`up to ${Math.round(c4.deepestCmToday)} cm of water`);
  await expect(page.getByTestId("gps-status")).toContainText("inside the zone");

  await expect(page.getByTestId("brig-send")).toBeDisabled();
  await page.getByTestId("brig-depth-30").click();
  await page.getByTestId("plus-tire").click();
  await page.getByTestId("plus-tire").click();
  await page.getByTestId("act-fumigated").check();
  await page.getByTestId("brig-send").click();

  // the next stop opens by itself
  await expect(page.getByTestId("stop-screen")).toContainText("Stop 2 of 2: zone E5");
  const sent = (await reports(page)).slice(before);
  expect(sent).toHaveLength(2);
  const water = sent.find((r) => r.type === "charco")!;
  const containers = sent.find((r) => r.type === "recipientes")!;
  expect(water).toMatchObject({ origin: "brigada", from_brigade: true, depth_cm: 30, date: summary.today, approx_location: false });
  expect(water.note).toContain("Brigada Norte");
  expect(water.note).toContain("fumigated");
  expect(Math.abs((water.lat as number) - c4.center.lat)).toBeLessThan(0.0001);
  expect(containers).toMatchObject({ origin: "brigada", from_brigade: true, containers: ["tire", "tire"] });
});

test("a stop with no GPS fix sends to the zone center, marked approximate, and a wrong code makes a resident report", async ({ page, context, request }) => {
  const summary = await loadSummary(request);
  const e5 = summary.zones.find((z) => z.id === "E5")!;
  const before = (await reports(page)).length;
  await context.clearPermissions();
  await openPage(page, `/brigade?route=E5&date=${summary.today}&brigade=Brigada%20Sur&c=00000000`, "en");
  await page.getByTestId("open-stop-E5").click();
  await expect(page.getByTestId("gps-status")).toContainText("could not be read");
  await page.getByTestId("brig-depth-12").click();
  await page.getByTestId("brig-send").click();
  await expect(page.getByTestId("day-summary")).toBeVisible();
  const sent = (await reports(page)).slice(before);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ type: "charco", origin: "brigada", from_brigade: false, approx_location: true, depth_cm: 12 });
  expect(sent[0].note).toContain("location: zone center");
  expect(Math.abs((sent[0].lat as number) - e5.center.lat)).toBeLessThan(0.0001);
});

test("None with the GPS outside the zone sends no dried report, and the day ends with a summary that survives a reload", async ({ page, context, request }) => {
  const summary = await loadSummary(request);
  const code = await brigadeCode(page);
  const before = (await reports(page)).length;
  await context.setGeolocation({ latitude: -5.12, longitude: -80.55, accuracy: 20 });
  await openPage(page, `/brigade?route=C4&date=${summary.today}&brigade=Brigada%20Este&c=${code}`, "en");
  await page.getByTestId("open-stop-C4").click();
  await expect(page.getByTestId("gps-status")).toContainText("outside the zone");
  await page.getByTestId("brig-depth-0").click();
  await page.getByTestId("brig-send").click();
  await expect(page.getByTestId("day-summary")).toContainText("Stops done: 1.");
  await expect(page.getByTestId("day-summary")).toContainText("Reports sent: 0.");
  expect((await reports(page)).length).toBe(before);
  await page.reload();
  await expect(page.getByTestId("day-summary")).toBeVisible();
  await expect(page.getByTestId("stop").first()).toHaveAttribute("data-done", "yes");
});

test("every text of the brigade page is in Spanish too", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openPage(page, `/brigade?route=C4&date=${summary.today}&brigade=X&c=00000000`, "es");
  await expect(page.getByTestId("progress")).toContainText("0 de 1 paradas hechas");
  await page.getByTestId("open-stop-C4").click();
  await expect(page.getByRole("heading", { name: "Parada 1 de 1: zona C4" })).toBeVisible();
  await expect(page.getByText("¿Hay agua en la calle?")).toBeVisible();
  await expect(page.getByTestId("brig-send")).toContainText("Enviar y seguir");
});
