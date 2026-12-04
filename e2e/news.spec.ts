// The News tab of the team page (spec 6): candidates with their marks, Approve, Place, Hide, Undo, hide all marked, and the confirmations.
// The server starts with three candidates (e2e/fixtures.ts); every scenario puts them back as it found them.
import { expect, test, type Page } from "@playwright/test";
import { openPage, stubOutside, watchErrors } from "./helpers";

test.beforeEach(async ({ page }) => {
  await stubOutside(page);
});

async function openNews(page: Page, lang: "es" | "en"): Promise<void> {
  await openPage(page, "/team", lang);
  await page.getByTestId("team-key-input").fill("test-team-key");
  await page.getByTestId("team-key-submit").click();
  await expect(page.getByTestId("team-signed-in")).toBeVisible();
  await page.getByTestId("tab-found").click();
  await expect(page.getByTestId("news-list")).toBeVisible();
}

const candidate = (page: Page, place: string) => page.getByTestId("news-candidate").filter({ hasText: place });

test("the team reviews the news: order, marks, approve and undo, place on the map, hide all marked, confirmations", async ({ page }) => {
  const errors = watchErrors(page);
  await openNews(page, "en");
  await expect(page.getByTestId("news-count")).toHaveText("3 news items are waiting for review.");
  await expect(page.getByTestId("tab-found")).toContainText("3");

  // unmarked candidates come before marked ones
  const marked = await page.getByTestId("news-candidate").evaluateAll((items) => items.map((i) => i.getAttribute("data-marked")));
  expect(marked).toEqual(["no", "yes", "yes"]);
  await expect(candidate(page, "Calle Inventada").getByTestId("news-marks")).toContainText("Not on OpenStreetMap under that name");
  await expect(candidate(page, "centro de Piura").getByTestId("news-marks")).toContainText("Too vague");

  // the search buttons ask first, with the credits from the credits file
  await page.getByTestId("news-search-day").click();
  await expect(page.getByTestId("news-confirm")).toHaveText(/up to ~26 of the 800 credits left/);
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByTestId("news-search-week").click();
  await expect(page.getByTestId("news-confirm")).toHaveText(/up to ~26 of the 800 credits left/);
  await page.getByRole("button", { name: "Cancel" }).click();

  // approve a located candidate, then undo it
  const clean = candidate(page, "Av. Grau con Ca. Libertad");
  await clean.getByTestId("news-approve").click();
  await expect(clean).toHaveAttribute("data-status", "approved");
  await expect(page.getByTestId("news-count")).toHaveText("2 news items are waiting for review.");
  await clean.getByTestId("news-undo").click();
  await expect(clean).toHaveAttribute("data-status", "pending");

  // an unlocated candidate is placed by a tap on the map, inside the block
  const loose = candidate(page, "Calle Inventada");
  await expect(loose.getByTestId("news-approve")).toHaveCount(0);
  await loose.getByTestId("news-place").click();
  const map = loose.getByTestId("report-map");
  await expect(map).toHaveAttribute("data-ready", "yes", { timeout: 30_000 });
  await map.click();
  await expect(loose).toHaveAttribute("data-status", "approved");
  await loose.getByTestId("news-undo").click();
  await expect(loose).toHaveAttribute("data-status", "pending");

  // hide all marked, with its confirmation, then undo both
  await page.getByTestId("news-hide-marked").click();
  await expect(page.getByTestId("news-confirm")).toContainText("2 candidates with marks will be hidden");
  await page.getByTestId("news-confirm-yes").click();
  await expect(loose).toHaveAttribute("data-status", "hidden");
  await expect(candidate(page, "centro de Piura")).toHaveAttribute("data-status", "hidden");
  await loose.getByTestId("news-undo").click();
  await expect(loose).toHaveAttribute("data-status", "pending");
  await candidate(page, "centro de Piura").getByTestId("news-undo").click();
  await expect(page.getByTestId("news-count")).toHaveText("3 news items are waiting for review.");
  expect(errors).toEqual([]);
});

test("the news marks and texts are in Spanish too", async ({ page }) => {
  const errors = watchErrors(page);
  await openNews(page, "es");
  await expect(page.getByTestId("news-count")).toHaveText("3 noticias esperan revisión.");
  await expect(candidate(page, "centro de Piura").getByTestId("news-marks")).toContainText("Demasiado general");
  await expect(candidate(page, "Av. Grau con Ca. Libertad").getByTestId("news-approve")).toHaveText("Aprobar");
  expect(errors).toEqual([]);
});
