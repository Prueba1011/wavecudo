// The Health team page: five figures, the ranked priorities, the route and its brigade link, "did we get it right?", and what the server found.
import { expect, test, type Page } from "@playwright/test";
import { loadSummary, mapReady, openPage, stubOutside, watchErrors } from "./helpers";

const TEAM_KEY = "test-team-key";

test.beforeEach(async ({ page }) => {
  await stubOutside(page);
  await asVisitorOutsideTheMachine(page);
});

/** The test browser runs on the server machine, which the server treats as the team. Calls to the API get a foreign address, as they would behind a proxy. */
async function asVisitorOutsideTheMachine(page: Page): Promise<void> {
  await page.route((url) => url.hostname === "127.0.0.1" && url.pathname.startsWith("/api/"), (route) => route.continue({ headers: { ...route.request().headers(), "x-forwarded-for": "198.51.100.7" } }));
}

async function signIn(page: Page): Promise<void> {
  await page.getByTestId("team-key-input").fill(TEAM_KEY);
  await page.getByTestId("team-key-submit").click();
  await expect(page.getByTestId("team-signed-in")).toBeVisible();
}

test("the five headline figures come from the summary", async ({ page, request }) => {
  const summary = await loadSummary(request);
  const errors = watchErrors(page);
  await openPage(page, "/team", "en");
  const heads = page.getByTestId("headlines");
  await expect(heads).toBeVisible();

  const f = summary.forecast;
  await expect(page.getByTestId("headline-peak")).toContainText(`Dec ${Number(f.mosquitoPeak!.slice(8, 10))}`);
  await expect(page.getByTestId("headline-peak")).not.toContainText("or later");
  await expect(page.getByTestId("headline-cases")).toContainText(`Dec ${Number(f.casesStart!.slice(8, 10))}`);
  await expect(page.getByTestId("headline-cases")).toContainText(`week ${f.casesStartWeek!.week} · ${f.daysToCases} days after the peak`);
  const high = summary.zones.filter((z) => z.alert.level === "high").length;
  const medium = summary.zones.filter((z) => z.alert.level === "medium").length;
  await expect(page.getByTestId("headline-zones")).toContainText(`${high} + ${medium}`);
  await expect(page.getByTestId("headline-zones")).toContainText(`of ${summary.grid.zoneCount} zones`);
  const wet = summary.zones.filter((z) => z.hectaresByDay[summary.days.todayIndex] >= 1).length;
  await expect(page.getByTestId("headline-water")).toContainText(String(wet));
  const m = summary.measurement;
  await expect(page.getByTestId("headline-hits")).toContainText(`${m.hitsAlone} of ${m.judged}`);
  await expect(page.getByTestId("headline-hits")).toContainText(`with earlier reports: ${m.hitsWithReports} of ${m.judged}`);
  expect(errors).toEqual([]);
});

test("priorities are ranked by level and score, ten at a time, with reasons, action and a water chip", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openPage(page, "/team", "en");
  const rows = page.getByTestId("priority-row");
  await expect(rows).toHaveCount(10);
  const ranked = [...summary.zones].sort((a, b) => a.priority.rank - b.priority.rank);
  for (let i = 0; i < 10; i++) {
    await expect(rows.nth(i)).toHaveAttribute("data-zone", ranked[i].id);
    await expect(rows.nth(i)).toContainText(ranked[i].priority.action.en);
    if (ranked[i].priority.reasons[0]) await expect(rows.nth(i)).toContainText(ranked[i].priority.reasons[0].en);
    if (ranked[i].deepestCmToday >= 10) await expect(rows.nth(i)).toContainText(`Water ${Math.round(ranked[i].deepestCmToday)} cm`);
  }
  // every high zone is listed above every medium one
  const levels = await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-level")));
  const order = { high: 3, medium: 2, low: 1, none: 0 } as Record<string, number>;
  for (let i = 1; i < levels.length; i++) expect(order[levels[i - 1]!]).toBeGreaterThanOrEqual(order[levels[i]!]);
  await expect(page.getByText("The priority rule is our own")).toBeVisible();

  await page.getByTestId("show-more").click();
  await expect(rows).toHaveCount(20);
  await mapReady(page, "team-map");
});

test("the team key unlocks the brigade link; a route is built, remembered, and copied", async ({ page, request, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openPage(page, "/team", "en");

  // without the key: a sign-in box, no link
  await expect(page.getByTestId("team-signin")).toBeVisible();
  await page.getByTestId("route-check-C4").check();
  await expect(page.getByTestId("route-link")).toHaveCount(0);
  await page.getByTestId("team-key-input").fill("not-the-key");
  await page.getByTestId("team-key-submit").click();
  await expect(page.getByTestId("team-key-wrong")).toBeVisible();

  await signIn(page);
  await page.getByTestId("route-check-E5").check();
  await expect(page.getByTestId("route-item")).toHaveCount(2);
  await expect(page.getByTestId("route-bar")).toContainText("C4 → E5");
  await page.getByTestId("route-brigade").fill("Brigada Norte");
  await page.getByTestId("route-date").fill("2026-12-05");

  const code = ((await (await request.get("/api/brigade-code")).json()) as { code: string }).code;
  expect(code).toMatch(/^[0-9a-f]{8}$/);
  const link = page.getByTestId("route-link");
  await expect(link).toHaveText(new RegExp(`/brigade\\?route=C4,E5&date=2026-12-05&brigade=Brigada%20Norte&c=${code}$`));
  await expect(page.getByTestId("open-link")).toHaveAttribute("href", /\/brigade\?route=C4,E5/);
  await expect(page.getByTestId("whatsapp-link")).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
  await page.getByTestId("copy-link").click();
  await expect(page.getByTestId("copy-link")).toHaveText("Copied ✓");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`c=${code}`);

  // the key and the route are remembered on the device
  await page.reload();
  await expect(page.getByTestId("team-signed-in")).toBeVisible();
  await expect(page.getByTestId("route-item")).toHaveCount(2);
  await expect(page.getByTestId("route-brigade")).toHaveValue("Brigada Norte");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByTestId("team-signin")).toBeVisible();
});

test("did we get it right? shows the measured numbers, the 2023 warning, a forecast to check, and every judged report", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openPage(page, "/team", "en");
  await page.getByTestId("tab-right").click();
  const m = summary.measurement;
  const figures = page.getByTestId("right-figures");
  await expect(figures).toContainText(`the model got ${m.hitsAlone} right on its own and ${m.hitsWithReports} with the earlier reports`);
  await expect(figures).toContainText(`${m.falseAlarmsAlone} on its own`);
  await expect(figures).toContainText("a bit better than chance");
  await expect(figures).toContainText(`${m.pressWet} of ${m.pressTotal} places`);
  await expect(figures).toContainText(`${summary.replay2023!.weeksOfWarning} weeks before the real peak`);
  await expect(page.getByTestId("right-forecast")).toContainText("these are forecast dates".replace("these", "These"));
  await expect(page.getByTestId("report-table").locator("tbody tr")).toHaveCount(m.judged);
  await expect(page.getByText("Where the model fails")).toBeVisible();
});

test("what the server found: the news asks for the team key, and the updates list their sources", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openPage(page, "/team", "en");
  await page.getByTestId("tab-found").click();
  await expect(page.getByTestId("news-panel")).toContainText("Enter the team key to review the news.");
  const updates = page.getByTestId("updates");
  await expect(updates.getByTestId("update-calc")).toContainText(`${summary.calculation.reportsApplied} of ${summary.calculation.reportsTotal} reports`);
  await expect(updates.getByTestId("update-rain")).toContainText("backup copy");
  await expect(updates.getByTestId("update-minsa")).toContainText("entered by hand each week");
  await expect(updates.getByTestId("update-pumps")).toContainText("assumed flow");
  await expect(updates.getByTestId("update-pumps")).toContainText("measured flow");
  await expect(updates.getByTestId("update-radar")).toContainText("Sentinel-1");
  await expect(updates.getByTestId("update-cerca")).toContainText("Not connected yet");
  // "Recalculate now" is for the team only
  await expect(page.getByTestId("recalculate")).toHaveCount(0);
  await page.getByTestId("tab-priorities").click();
  await signIn(page);
  await page.getByTestId("tab-found").click();
  await expect(page.getByTestId("recalculate")).toBeVisible();
});

test("the Updates row of the radar shows the latest pass and its flood hectares", async ({ page }) => {
  await openPage(page, "/team", "en");
  await page.getByTestId("tab-found").click();
  await expect(page.getByTestId("radar-row")).toContainText("Latest pass: Nov 30", { timeout: 30_000 });
  await expect(page.getByTestId("radar-row")).toContainText(/\d+(\.\d)? ha of flood observed/);
});