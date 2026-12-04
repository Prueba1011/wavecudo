// Shared by the browser scenarios: stubs for what the browser would fetch from outside, the console watcher, and a few facts read from the summary.
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import type { Summary, ZoneSummary } from "../src/model/types";
import { stubRadar } from "./radar-stub";

// A one-pixel gray tile (the map stretches it), so the maps do not need the network.
const TILE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

/** The place Nominatim "finds" in the tests: Plaza de Armas de Piura (inside the block), and a place outside the block. */
export const PLAZA = { lat: -5.19712, lon: -80.62662 };
export const FAR_AWAY = { lat: -5.12, lon: -80.55 };

export async function stubOutside(page: Page, options: { radar?: boolean } = {}): Promise<void> {
  if (options.radar !== false) await stubRadar(page);
  await page.route(/tile\.openstreetmap\.org/, (route) => route.fulfill({ status: 200, contentType: "image/png", body: TILE }));
  await page.route(/arcgisonline\.com/, (route) => route.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: TILE }));
  await page.route(/nominatim\.openstreetmap\.org\/search/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        { display_name: "Plaza de Armas, Piura", lat: String(PLAZA.lat), lon: String(PLAZA.lon) },
        { display_name: "Un lugar lejos del bloque, Piura", lat: String(FAR_AWAY.lat), lon: String(FAR_AWAY.lon) },
      ]),
    }),
  );
}

/** Collects what the browser console and the page report as errors. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  return errors;
}

export async function loadSummary(request: APIRequestContext): Promise<Summary> {
  const response = await request.get("/data/summary/b0_0");
  expect(response.ok()).toBe(true);
  return (await response.json()) as Summary;
}

/** The zone whose bounds hold a point, read from the summary and not from the app's own lookup. */
export function zoneContaining(summary: Summary, lat: number, lon: number): ZoneSummary | undefined {
  return summary.zones.find((z) => lat <= z.bounds.north && lat >= z.bounds.south && lon >= z.bounds.west && lon <= z.bounds.east);
}

export async function openPage(page: Page, url: string, lang: "es" | "en" = "es"): Promise<void> {
  const joined = url.includes("?") ? `${url}&lang=${lang}` : `${url}?lang=${lang}`;
  await page.goto(joined);
}

/** Waits until the map of the page has been created. */
export async function mapReady(page: Page, testId: string): Promise<void> {
  await expect(page.getByTestId(testId)).toHaveAttribute("data-ready", "yes", { timeout: 30_000 });
}
