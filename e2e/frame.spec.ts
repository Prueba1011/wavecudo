// The frame of every page: language, header, text in both languages on every page, and an empty browser console.
import { expect, test } from "@playwright/test";
import { loadSummary, mapReady, openPage, stubOutside, watchErrors } from "./helpers";

test.beforeEach(async ({ page }) => {
  await stubOutside(page);
});

const PAGES = ["/", "/zone?z=C4", "/zone?z=Z9", "/report?z=C4", "/how-it-works", "/team", "/map3d", "/agents", "/brigade"];

/** What a visitor can read: the text of the page, and the texts in labels, titles, alt texts and placeholders. */
async function visibleTexts(page: import("@playwright/test").Page): Promise<string> {
  return page.evaluate(() => {
    const parts: string[] = [document.body.innerText];
    document.querySelectorAll("[aria-label],[title],[alt],[placeholder]").forEach((el) => {
      for (const a of ["aria-label", "title", "alt", "placeholder"]) {
        const v = el.getAttribute(a);
        if (v) parts.push(v);
      }
    });
    return parts.join("\n");
  });
}

async function settle(page: import("@playwright/test").Page, url: string): Promise<void> {
  if (url === "/" || url.startsWith("/zone?z=C4")) await page.getByTestId(url === "/" ? "poster" : "poster").waitFor({ timeout: 30_000 });
  else if (url.startsWith("/zone")) await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 30_000 });
  else if (url.startsWith("/report")) await page.getByTestId("choose-water").waitFor({ timeout: 30_000 });
  else if (url.startsWith("/how")) await page.getByTestId("accuracy").waitFor({ timeout: 30_000 });
  else await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  if (url === "/") await mapReady(page, "home-map");
  if (url.startsWith("/zone?z=C4")) await mapReady(page, "zone-map");
}

const RAW_KEY =
  /\b(?:nav|role|lang|common|status|soon|level|unit|home|chart|search|gps|fig|play|legend|map|card|footer|zone|todo|layer|marker|bars|places|rlist|origin|rtype|report|hand|photo|depth|cont|rmap|when|news|note|queue|done|err|how|gl|verdict|dengue)\.[a-z0-9_]+(?:\.[a-z0-9_]+)*\b/;

const SPANISH_ONLY = ["Cargando", "Reportar aquí", "Qué hacer", "Ver mi zona", "ALERTA DE", "Inicio", "Elija su zona", "Cómo funciona", "Equipo de salud", "Agentes de IA", "Mapa 3D"];
const ENGLISH_ONLY = ["Loading", "Report here", "What to do", "See my zone", "CITYWIDE", "Home", "Choose your zone", "How it works", "Health team", "AI agents", "3D map"];

for (const lang of ["en", "es"] as const) {
  test(`every page shows all its interface text in ${lang === "en" ? "English" : "Spanish"} and keeps the console free of errors`, async ({ page }) => {
    const errors = watchErrors(page);
    for (const url of PAGES) {
      await openPage(page, url, lang);
      await settle(page, url);
      const text = await visibleTexts(page);
      expect(text, `${url} shows a raw text key`).not.toMatch(RAW_KEY);
      const foreign = lang === "en" ? SPANISH_ONLY : ENGLISH_ONLY;
      for (const word of foreign) expect(text, `${url} in ${lang} shows "${word}"`).not.toContain(word);
      expect(await page.locator("html").getAttribute("lang")).toBe(lang);
    }
    expect(errors).toEqual([]);
  });
}

test("the language comes from ?lang, then the ES/EN button (remembered), then the browser", async ({ page, browser }) => {
  // the browser here speaks Spanish (Peru)
  await page.goto("/");
  await expect(page.getByText("ALERTA DE ZANCUDO EN LA CIUDAD")).toBeVisible();
  await page.getByRole("button", { name: "Cambiar a inglés" }).click();
  await expect(page.getByText("CITYWIDE MOSQUITO ALERT")).toBeVisible();
  await page.reload();
  await expect(page.getByText("CITYWIDE MOSQUITO ALERT")).toBeVisible();
  // ?lang beats the remembered choice, and is remembered in its turn
  await page.goto("/?lang=es");
  await expect(page.getByText("ALERTA DE ZANCUDO EN LA CIUDAD")).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("ALERTA DE ZANCUDO EN LA CIUDAD")).toBeVisible();

  const english = await browser.newContext({ locale: "en-US" });
  const other = await english.newPage();
  await stubOutside(other);
  await other.goto("/");
  await expect(other.getByText("CITYWIDE MOSQUITO ALERT")).toBeVisible();
  await english.close();
});

test("the header shows the mark alone on Home, the role elsewhere, and a compact bar on the report page", async ({ page }) => {
  await openPage(page, "/", "en");
  await expect(page.locator(".site-header .role")).toHaveCount(0);
  for (const name of ["Home", "How it works", "Health team", "3D map", "AI agents"]) await expect(page.locator(".nav").getByRole("link", { name })).toBeVisible();
  await expect(page.locator(".mark")).toContainText("WAVECUDO");

  await openPage(page, "/zone?z=C4", "en");
  await expect(page.locator(".site-header .role")).toHaveText("My zone");

  await openPage(page, "/report?z=C4", "en");
  await expect(page.locator(".nav")).toHaveCount(0);
  await expect(page.getByTestId("back-link")).toBeVisible();
  await expect(page.getByTestId("hand-switch")).toBeVisible();

  await openPage(page, "/team", "en");
  await expect(page.getByRole("heading", { name: "This page is not available yet" })).toBeVisible();
  await expect(page.locator(".nav").getByRole("link", { name: "Health team" })).toHaveCount(0);
});

test("how it works explains the chain, the limits and how often the model is right, from the summary", async ({ page, request }) => {
  const summary = await loadSummary(request);
  await openPage(page, "/how-it-works", "en");
  await expect(page.locator("ol.chain li")).toHaveCount(6);
  await expect(page.locator(".cards .card")).toHaveCount(6);
  const m = summary.measurement;
  const accuracy = page.getByTestId("accuracy");
  await expect(accuracy).toContainText(`the model got ${m.hitsAlone} right on its own and ${m.hitsWithReports} with the earlier reports`);
  await expect(accuracy).toContainText(`AUC of ${m.basinAuc!.toFixed(2)}`);
  await expect(accuracy).toContainText("a bit better than chance");
  await expect(accuracy).toContainText(`${m.pressWet} of ${m.pressTotal} places`);
  await expect(accuracy).toContainText(`${summary.replay2023!.weeksOfWarning} weeks before the real dengue peak`);
  await expect(accuracy).toContainText("our own");
  await expect(page.getByTestId("limits")).toContainText("short floods downtown are missed");
  await expect(page.getByTestId("limits")).toContainText("partly assumed");
  await expect(page.getByTestId("limits")).toContainText("Each city block is calculated on its own");
  await expect(page.getByTestId("limits")).toContainText("2023 replay covers the main block only");
});
