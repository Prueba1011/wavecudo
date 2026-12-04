// The 3D map on the CPU engine (works in any browser): it loads, plays, follows the slider, switches mode, opens a day and
// simulates again when a report arrives. The GPU scenario is in map3d-gpu.spec.ts.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { Summary } from "../src/model/types";
import { loadSummary, openPage, stubOutside, watchErrors } from "./helpers";
import { stubRadarDown } from "./radar-stub";

test.beforeEach(async ({ page }, info) => {
  // each scenario runs two water simulations on the CPU (about 40 s), so on the phone size only the load and the Spanish page run; the rest run on the desktop size
  test.skip(info.project.name === "phone" && !/computes the water|Spanish/.test(info.title), "covered at the desktop size");
  info.setTimeout(240_000); // two water runs of 108 days on the CPU, and 167 days for 2023
  await stubOutside(page);
});

const READY = { timeout: 120_000 };

async function openMap(page: Page, query = "engine=cpu", lang: "es" | "en" = "en"): Promise<void> {
  await openPage(page, `/map3d?${query}`, lang);
  await expect(page.getByTestId("map3d-page")).toHaveAttribute("data-state", "ready", READY);
}

function number(text: string | null): number {
  const match = /-?[\d.,]+/.exec(text ?? "");
  return match ? Number(match[0].replace(/,/g, "")) : NaN;
}

/**
 * The server's summary with the same reports the page reads. Other scenarios send reports, so when the summary is behind,
 * this asks for a calculation (the test runs on the server machine, which counts as the team) and waits for it.
 */
async function currentSummary(request: APIRequestContext): Promise<Summary> {
  const reports = (await (await request.get("/api/reports")).json()) as { reports: unknown[] };
  let summary = await loadSummary(request);
  if (summary.calculation.reportsTotal === reports.reports.length) return summary;
  const asked = await request.post("/api/recalculate");
  expect([202, 409]).toContain(asked.status());
  await expect
    .poll(async () => {
      const status = (await (await request.get("/api/status")).json()) as { running: unknown };
      summary = await loadSummary(request);
      return !status.running && summary.calculation.reportsTotal === reports.reports.length;
    }, { timeout: 200_000, intervals: [3000] })
    .toBe(true);
  return summary;
}

test("the page computes the water on the CPU and today's figures match the summary", async ({ page, request }) => {
  const summary = await currentSummary(request);
  const errors = watchErrors(page);
  await openMap(page);
  await expect(page.getByTestId("engine-label")).toContainText("CPU");
  await expect(page.getByTestId("engine-used")).toContainText("CPU");
  await expect(page.getByTestId("engine-reason")).toContainText("?engine=cpu");
  await expect(page.getByTestId("block-name")).toContainText(summary.area.name.en);
  // the slider opens on today
  const today = summary.today;
  const todayHa = summary.zones.reduce((s, z) => s + z.hectaresByDay[summary.days.todayIndex], 0);
  const shown = number(await page.getByTestId("fig-water").textContent());
  expect(Math.abs(shown - todayHa)).toBeLessThanOrEqual(Math.max(0.1, todayHa * 0.01));
  const many = summary.zones.filter((z) => z.levelToday === "high").length;
  expect(Number(await page.getByTestId("fig-many").textContent())).toBeGreaterThanOrEqual(many);
  // "is the model right?" shows the measured hits, and agrees with the server's summary
  const m = summary.measurement;
  await expect(page.getByTestId("right-hits")).toContainText(`${m.hitsAlone}`);
  await expect(page.getByTestId("right-agrees")).toBeVisible();
  await expect(page.getByTestId("balance")).toContainText("0.1 %");
  expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(errors).toEqual([]);
});

test("play runs 5 days per second and pauses at today with its banner", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openMap(page);
  const slider = page.getByTestId("day-slider");
  const stop = Number(await slider.inputValue());
  await slider.fill(String(stop - 10));
  const started = Date.now();
  await page.getByTestId("play").click();
  await expect(page.getByTestId("banner")).toBeVisible({ timeout: 10_000 });
  const elapsed = Date.now() - started;
  expect(elapsed).toBeGreaterThan(1500);
  expect(elapsed).toBeLessThan(3500);
  expect(await slider.inputValue()).toBe(String(stop));
  await expect(page.getByTestId("banner")).toContainText("today · what follows is forecast");
  // it holds for 2.6 s, then goes on
  await page.waitForTimeout(1500);
  expect(await slider.inputValue()).toBe(String(stop));
  await expect(page.getByTestId("banner")).toBeHidden({ timeout: 3000 });
  await expect(async () => expect(Number(await slider.inputValue())).toBeGreaterThan(stop)).toPass({ timeout: 5000 });
  await expect(page.getByTestId("wave-label")).toContainText("forecast");
  expect(summary.today).toBeTruthy();
});

test("the day slider changes the figures of the side panel, and they match the summary", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openMap(page);
  const slider = page.getByTestId("day-slider");
  const stop = Number(await slider.inputValue());
  const before = number(await page.getByTestId("fig-water").textContent());
  // ten days before today: the summary has that day too
  const day = summary.days.todayIndex - 10;
  const expectedHa = summary.zones.reduce((s, z) => s + z.hectaresByDay[day], 0);
  await slider.fill(String(stop - 10));
  const shown = number(await page.getByTestId("fig-water").textContent());
  expect(Math.abs(shown - expectedHa)).toBeLessThanOrEqual(Math.max(0.1, expectedHa * 0.01));
  await slider.fill("0");
  await expect(page.getByTestId("wave-label")).toContainText("FIRST WAVE · THE WATER");
  expect(before).toBeGreaterThanOrEqual(0);
});

test("the 2023 mode shows the weeks of warning of the stored replay", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openMap(page);
  await page.getByTestId("mode-2023").click();
  await expect(page.getByTestId("map3d-page")).toHaveAttribute("data-mode", "2023");
  await expect(page.getByTestId("fig-warning")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId("fig-warning")).toContainText(String(summary.replay2023!.weeksOfWarning));
  await expect(page.getByTestId("side-right")).toContainText(`${summary.replay2023!.weeksOfWarning} weeks`);
  // 1 March to 30 June 2023
  await expect(page.getByTestId("day-label")).toBeVisible();
  const slider = page.getByTestId("day-slider");
  expect(Number(await slider.getAttribute("max"))).toBe(121);
  // the pause is "three weeks later"
  await slider.fill(String(Number(await slider.inputValue()) - 3));
  await page.getByTestId("play").click();
  await expect(page.getByTestId("banner")).toContainText("three weeks later", { timeout: 10_000 });
});

test("?day= opens that day", async ({ page, request }) => {
  const summary = await loadSummary(request);
  const date = summary.days.dates[summary.days.todayIndex - 5];
  await openMap(page, `engine=cpu&day=${date}`);
  const [, month, day] = date.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  await expect(page.getByTestId("day-label")).toContainText(`${months[month - 1]} ${day}`);
});

test("the page works in Spanish and keeps the console clean", async ({ page }) => {
  const errors = watchErrors(page);
  await openMap(page, "engine=cpu", "es");
  await expect(page.getByTestId("engine-label")).toContainText("CPU");
  await expect(page.getByTestId("wave-label")).toContainText(/OLA/);
  await expect(page.getByTestId("side-balance")).toContainText("Balance del agua");
  expect(errors).toEqual([]);
});
test("the scene draws water only where it is 2 cm deep, with the second wave later, and the layers start as the brief says", async ({ page, request }) => {
  const summary = await loadSummary(request);
  const errors = watchErrors(page);
  await openMap(page);
  const scene = page.getByTestId("scene");
  await expect(scene.locator("canvas")).toBeVisible();
  // default layers: streets, zones and pumps, and the pins of the reports
  await expect(scene).toHaveAttribute("data-layers", "streets,zones,pumps,pins");
  await expect(scene).toHaveAttribute("data-streets", /^[1-9]\d*\/\d+$/);
  // water cells follow the day: the same hectares as the side panel (a cell is 2 cm of water or more, never the river)
  const cellHa = (summary.grid.cellMeters[0] * summary.grid.cellMeters[1]) / 10_000;
  const cells = Number(await scene.getAttribute("data-water-cells"));
  const shown = number(await page.getByTestId("fig-water").textContent());
  expect(Math.abs(cells * cellHa - shown)).toBeLessThanOrEqual(0.06);
  // the first wave: no hatching and no particles
  await page.getByTestId("day-slider").fill("0");
  await expect(scene).toHaveAttribute("data-second-wave", "no");
  await expect(scene).toHaveAttribute("data-hatch-cells", "0");
  await expect(scene).toHaveAttribute("data-particles", "0");
  // the second wave: hatching and 1,400 particles, with the water at 0.55 of its opacity
  const slider = page.getByTestId("day-slider");
  const last = Number(await slider.getAttribute("max"));
  await slider.fill(String(last - 8));
  await expect(scene).toHaveAttribute("data-second-wave", "yes");
  expect(Number(await scene.getAttribute("data-hatch-cells"))).toBeGreaterThan(0);
  await expect(scene).toHaveAttribute("data-particles", "1400");
  expect(errors).toEqual([]);
});

test("the layers panel turns layers on and off, and the legend uses the colors of the map", async ({ page }) => {
  await openMap(page);
  // the state of the panel is on the page element, so this check does not depend on the 3D scene being drawn
  const root = page.getByTestId("map3d-page");
  await expect(root).toHaveAttribute("data-layers", "streets,zones,pumps,pins");
  await page.getByTestId("layer-flooding").check();
  await page.getByTestId("layer-dengue").check();
  await expect(root).toHaveAttribute("data-layers", /flooding/);
  await expect(root).toHaveAttribute("data-layers", /dengue/);
  await page.getByTestId("layer-streets").uncheck();
  await expect(root).not.toHaveAttribute("data-layers", /streets/);
  await page.getByTestId("legend-panel").locator("summary").click();
  const colors = await page.getByTestId("legend-row").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-color")));
  // water, mosquito, pumps, press and markets, and the dengue border, as the night palette fixes them
  expect(colors).toEqual(expect.arrayContaining(["#36d1ff", "#ff3d8d", "#50e68c", "#ffb347", "#c2362b"]));
});
test("the radar layer and the team row show the stubbed pass; with the catalog down they say why", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openMap(page);
  const panel = page.getByTestId("side-radar");
  await expect(panel).toHaveAttribute("data-state", "idle");
  await panel.locator("summary").click();
  await expect(page.getByTestId("radar-latest")).toContainText("Nov 30");
  await expect(page.getByTestId("radar-latest")).toContainText(/\d+(\.\d)? ha/);
  await expect(page.getByTestId("radar-passes")).toContainText("Nov 30");
  await page.getByTestId("layer-radar").check();
  await expect(page.getByTestId("map3d-page")).toHaveAttribute("data-layers", /radar/);
  expect(summary.today).toBeTruthy();
});

test("with the radar catalog down the panel says why and the page keeps working", async ({ page }) => {
  await stubRadarDown(page);
  const errors = watchErrors(page);
  await openMap(page);
  await page.getByTestId("side-radar").locator("summary").click();
  await expect(page.getByTestId("radar-error")).toContainText("could not be reached");
  await expect(page.getByTestId("fig-water")).toBeVisible();
  // the 503 of the stub is the only thing the console may report
  expect(errors.filter((e) => !/503/.test(e))).toEqual([]);
});