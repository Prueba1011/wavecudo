// Other parts of the city (spec 6): the area selector with two modeled blocks, "Another part of the city", asking for a block from
// the Home map, the fallback to the main block, and the 3D page opening a block whose terrain is ready.
import { expect, test } from "@playwright/test";
import { mapReady, openPage, stubOutside, watchErrors } from "./helpers";

test.beforeEach(async ({ page }) => {
  await stubOutside(page);
});

test("Home shows the area selector with two modeled blocks and the other block dashed with its status", async ({ page }) => {
  const errors = watchErrors(page);
  await openPage(page, "/?area=b0_0", "en");
  await mapReady(page, "home-map");
  const select = page.getByTestId("area-select");
  await expect(select).toBeVisible();
  await expect(select.locator("option")).toHaveText(["Downtown Piura", "Castilla · Miraflores"]);
  await expect(page.locator(".block-label.modeled")).toHaveText("modeled · tap it");

  await page.getByTestId("another-part").click();
  await expect(page.getByTestId("outside-note")).toContainText("Zoom the map out and tap the part of the city");

  // a tap outside the modeled block marks that block and offers to ask for it
  await page.getByTestId("home-map").click({ position: { x: 3, y: 3 } });
  const card = page.getByTestId("block-request");
  await expect(card).toBeVisible();
  const ask = card.getByTestId("ask-area");
  if (await ask.isVisible()) {
    await ask.click();
    await expect(card).toContainText("Area requested");
  } else {
    await expect(card).toContainText("requested");
  }
  await expect(page.locator(".block-label.requested").first()).toHaveText("requested");
  expect(errors).toEqual([]);
});

test("choosing the other block opens it, and a block without a summary falls back to the main block", async ({ page }) => {
  await openPage(page, "/?area=b1_0", "es");
  await mapReady(page, "home-map");
  await expect(page.getByTestId("area-select")).toHaveValue("b1_0");
  await openPage(page, "/?area=b5_5", "es");
  await mapReady(page, "home-map");
  await expect(page.getByTestId("area-select")).toHaveValue("b0_0");
  // back to the main block for the other scenarios of this browser
  await openPage(page, "/?area=b0_0", "es");
});

test("the 3D page opens a block whose terrain is ready and offers another part of the city", async ({ page }) => {
  await openPage(page, "/map3d?area=b1_0&engine=cpu", "en");
  await expect(page.getByTestId("block-select")).toHaveValue("b1_0", { timeout: 30_000 });
  await expect(page.getByTestId("see-another")).toHaveAttribute("href", "/?another=1");
  await expect(page.getByTestId("map3d-page")).toHaveAttribute("data-state", /running|ready/, { timeout: 60_000 });
});
