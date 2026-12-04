// The report flow for each type, with the camera and the GPS mocked: a pin on the map, sending, the done screen, and waiting offline.
import { expect, test, type Page } from "@playwright/test";
import { loadSummary, mapReady, openPage, stubOutside, watchErrors } from "./helpers";

test.beforeEach(async ({ page }) => {
  await stubOutside(page);
});

async function reportCount(page: Page): Promise<number> {
  const response = await page.request.get("/api/reports");
  return ((await response.json()) as { reports: unknown[] }).reports.length;
}

async function lastReports(page: Page): Promise<Record<string, unknown>[]> {
  const response = await page.request.get("/api/reports");
  return ((await response.json()) as { reports: Record<string, unknown>[] }).reports;
}

/** A tap in the middle of the report map places the pin. */
async function placePin(page: Page): Promise<void> {
  await mapReady(page, "report-map");
  const map = page.getByTestId("report-map");
  await map.scrollIntoViewIfNeeded();
  const box = (await map.boundingBox())!;
  await map.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(page.getByTestId("report-pin")).toBeVisible();
  await expect(page.getByTestId("point-info")).toContainText(/Point in zone|Punto en la zona/);
}

test("three big buttons with subtitles, on the side of the holding thumb, with a hand switch that is remembered", async ({ page }) => {
  await openPage(page, "/report?z=C4", "en");
  for (const [id, title, sub] of [
    ["water", "There is water in the street", "A puddle or a flooded street"],
    ["containers", "Containers with water", "Buckets, tires or tanks with standing water"],
    ["dried", "It dried up", "The water that was there is gone"],
  ]) {
    await expect(page.getByTestId(`choose-${id}`)).toContainText(title);
    await expect(page.getByTestId(`choose-${id}`)).toContainText(sub);
  }
  await expect(page.locator(".big-buttons")).toHaveClass(/right/);
  await page.getByTestId("hand-switch").click();
  await expect(page.locator(".big-buttons")).toHaveClass(/left/);
  await page.reload();
  await expect(page.locator(".big-buttons")).toHaveClass(/left/);
  await page.getByTestId("hand-switch").click();
  await expect(page.getByTestId("back-link")).toHaveAttribute("href", "/zone?z=C4");
});

test("a water report: photo from the camera, depth on the body scale, a pin, the date, and the done screen", async ({ page, request }) => {
  const summary = await loadSummary(request);
  const errors = watchErrors(page);
  const before = await reportCount(page);
  await openPage(page, "/report?z=C4", "en");

  await page.getByTestId("choose-water").click();
  await page.getByTestId("open-camera").click();
  await expect(page.getByTestId("camera-video")).toBeVisible();
  await expect(async () => {
    const ready = await page.getByTestId("camera-video").evaluate((v: HTMLVideoElement) => v.videoWidth > 0);
    expect(ready).toBe(true);
  }).toPass({ timeout: 15_000 });
  await page.getByTestId("capture").click();
  await expect(page.getByTestId("photo-preview")).toBeVisible();
  await page.getByTestId("next").click();

  await expect(page.getByRole("heading", { name: "How deep is it?" })).toBeVisible();
  await expect(page.getByTestId("next")).toBeDisabled();
  await page.getByTestId("depth-30").click();
  await page.getByTestId("next").click();

  await placePin(page);
  await page.getByTestId("next").click();
  await page.getByTestId("when-yesterday").click();
  await page.getByTestId("note").fill("Esquina de la Av. Grau");
  await page.getByTestId("send").click();

  const done = page.getByTestId("done");
  await expect(done).toContainText("Done, your report was sent");
  await expect(done).toContainText("Water in the street");
  await expect(done).toContainText("Not verified");
  await expect(done).toContainText("expires in 3 days");
  await expect(done).toContainText("The map updates in about 3 minutes");
  const zoneLink = page.getByTestId("see-zone");
  const href = await zoneLink.getAttribute("href");
  expect(href).toMatch(/^\/zone\?z=[A-H][1-8]$/);
  expect(summary.zones.some((z) => `/zone?z=${z.id}` === href)).toBe(true);

  const reports = await lastReports(page);
  expect(reports.length).toBe(before + 1);
  const mine = reports.at(-1)!;
  expect(mine).toMatchObject({ type: "charco", depth_cm: 30, date: "2026-12-02", note: "Esquina de la Av. Grau", origin: "map", from_brigade: false });
  expect(mine.photo_url).toMatch(/^\/data\/photos\/[0-9a-f]{12}\.jpg$/);
  expect(errors).toEqual([]);
});

test("a containers report: a photo is required, one tap on each container with its type, undo, and the photo carries the marks", async ({ page }) => {
  const before = await reportCount(page);
  await openPage(page, "/report?z=C4", "en");
  await page.getByTestId("choose-containers").click();
  await expect(page.getByText("For containers we need a photo.")).toBeVisible();
  await expect(page.getByTestId("next")).toBeDisabled();

  // a picture file from the gallery
  await page.getByTestId("photo-file").setInputFiles({
    name: "patio.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await expect(page.getByTestId("photo-preview")).toBeVisible();
  await page.getByTestId("next").click();

  const canvas = page.getByTestId("container-canvas");
  await expect(canvas).toBeVisible();
  await expect(page.getByTestId("next")).toBeDisabled();
  await page.getByTestId("kind-tire").click();
  await canvas.click({ position: { x: 40, y: 30 } });
  await page.getByTestId("kind-tank").click();
  await canvas.click({ position: { x: 90, y: 60 } });
  await expect(page.getByTestId("container-count")).toHaveText("2 containers marked");
  await page.getByTestId("undo-mark").click();
  await expect(page.getByTestId("container-count")).toHaveText("1 containers marked");
  await page.getByTestId("kind-bucket").click();
  await canvas.click({ position: { x: 100, y: 80 } });
  await page.getByTestId("next").click();

  await placePin(page);
  await page.getByTestId("next").click();
  await page.getByTestId("send").click();
  await expect(page.getByTestId("done")).toContainText("Containers with water");
  await expect(page.getByTestId("done")).toContainText("Not verified");
  await expect(page.getByTestId("done")).toContainText("expires in 8 days");

  const reports = await lastReports(page);
  expect(reports.length).toBe(before + 1);
  expect(reports.at(-1)).toMatchObject({ type: "recipientes", containers: ["tire", "bucket"], date: "2026-12-03" });
  expect(reports.at(-1)!.photo_url).toMatch(/^\/data\/photos\//);
});

test("the sample yard lets people try the container step, and the drawing never leaves the phone", async ({ page }) => {
  const before = await reportCount(page);
  await openPage(page, "/report?z=C4&type=containers", "en");
  await page.getByTestId("use-yard").click();
  await expect(page.getByTestId("photo-preview")).toBeVisible();
  await page.getByTestId("next").click();
  await page.getByTestId("container-canvas").click({ position: { x: 60, y: 50 } });
  await page.getByTestId("next").click();
  await placePin(page);
  await page.getByTestId("next").click();
  await page.getByTestId("send").click();
  await expect(page.getByTestId("done")).toBeVisible();
  const reports = await lastReports(page);
  expect(reports.length).toBe(before + 1);
  expect(reports.at(-1)!.photo_url).toBeNull();
});

test("a dried-up report has no photo and shows what it changes", async ({ page }) => {
  const before = await reportCount(page);
  await openPage(page, "/report?z=C4", "es");
  await page.getByTestId("choose-dried").click();
  await placePin(page);
  await page.getByTestId("next").click();
  await page.getByTestId("send").click();
  const done = page.getByTestId("done");
  await expect(done).toContainText("Listo, su reporte se envió");
  await expect(done).toContainText("Ya se secó");
  await expect(done).toContainText("el mapa quita el agua de ese punto");
  await expect(done).toContainText("Sin verificar");
  await expect(done).not.toContainText("vence");
  const reports = await lastReports(page);
  expect(reports.length).toBe(before + 1);
  expect(reports.at(-1)).toMatchObject({ type: "seco", depth_cm: null, containers: [] });
  await page.getByTestId("new-report").click();
  await expect(page.getByTestId("choose-water")).toBeVisible();
});

test("a news report carries its link, and a point outside Piura from the GPS is refused", async ({ page, context }) => {
  await openPage(page, "/report?z=C4&type=dried", "en");
  await context.setGeolocation({ latitude: -12.04, longitude: -77.03 });
  await mapReady(page, "report-map");
  await page.getByTestId("my-gps").click();
  await expect(page.getByTestId("map-message")).toHaveText("That point is outside Piura. Choose a place inside the city.");
  await expect(page.getByTestId("next")).toBeDisabled();

  await context.setGeolocation({ latitude: -5.19, longitude: -80.63, accuracy: 25 });
  await page.getByTestId("my-gps").click();
  await expect(page.getByTestId("point-info")).toContainText("Point in zone");
  await page.getByTestId("next").click();
  await page.getByText("From a news story").click();
  await page.getByTestId("news-link").fill("https://example.com/noticia-inundacion");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("done")).toBeVisible();
  const mine = (await lastReports(page)).at(-1)!;
  expect(mine).toMatchObject({ origin: "noticia", source_url: "https://example.com/noticia-inundacion", precision: 25 });
});

test("offline, a report waits on the phone and is sent when the connection returns", async ({ page, context }) => {
  const before = await reportCount(page);
  await openPage(page, "/report?z=C4&type=dried", "en");
  await placePin(page);
  await page.getByTestId("next").click();
  await context.setOffline(true);
  await page.getByTestId("send").click();
  await expect(page.getByTestId("done-queued")).toBeVisible();
  await expect(page.getByTestId("queue-status")).toContainText("1 waiting for a connection");
  await context.setOffline(false);
  await expect(page.getByTestId("queue-status")).toHaveCount(0, { timeout: 20_000 });
  await expect.poll(async () => reportCount(page), { timeout: 20_000 }).toBe(before + 1);
});

test("a report the server rejects shows the reason and does not wait on the phone", async ({ page }) => {
  await openPage(page, "/report?z=C4&type=dried", "en");
  await page.route("**/api/reports", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "Fecha no válida" }) }) : route.continue()));
  await placePin(page);
  await page.getByTestId("next").click();
  await page.getByTestId("send").click();
  await expect(page.getByTestId("send-error")).toContainText("The server rejected the report: Fecha no válida");
  await expect(page.getByTestId("queue-status")).toHaveCount(0);
});
