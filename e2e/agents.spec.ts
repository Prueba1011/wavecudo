// The AI agents page: a live client of the MCP server at /api/agents, in both languages, with an empty console.
import { expect, test } from "@playwright/test";
import { loadSummary, openPage, stubOutside, watchErrors } from "./helpers";

test.beforeEach(async ({ page }) => {
  await stubOutside(page);
});

for (const lang of ["es", "en"] as const) {
  test(`the agents page connects, shows the example conversation and runs a Try call (${lang})`, async ({ page, request }) => {
    const errors = watchErrors(page);
    const summary = await loadSummary(request);
    const top = [...summary.zones].sort((a, b) => a.priority.rank - b.priority.rank)[0];

    await openPage(page, "/agents", lang);
    await expect(page.getByTestId("agents-page")).toHaveAttribute("data-state", "connected", { timeout: 30_000 });
    await expect(page.getByTestId("agents-connection")).toHaveText(
      lang === "en" ? "connected · wavecudo 0.2.0 · MCP 2025-06-18 · 6 read-only tools" : "conectado · wavecudo 0.2.0 · MCP 2025-06-18 · 6 herramientas de solo lectura",
    );

    // the example is built from live calls: the top zone and the hit counts come from the summary
    const answer = page.getByTestId("agents-answer");
    await expect(answer).toBeVisible();
    await expect(answer).toContainText("weekly_priorities");
    await expect(answer).toContainText(top.id);
    await expect(answer).toContainText(String(summary.measurement.hitsAlone));
    await expect(page.getByTestId("agents-example")).toContainText(
      lang === "en" ? "Which Piura neighborhoods should be fumigated first this week" : "¿Qué barrios de Piura deberían fumigar primero esta semana",
    );

    // six tools with the page's own descriptions and their input shapes
    const list = page.getByTestId("agents-tool-list");
    for (const name of ["zone_forecast", "weekly_priorities", "places_at_risk", "recent_reports", "model_accuracy", "sources"]) {
      await expect(list.getByTestId(`agents-tool-${name}`)).toBeVisible();
    }
    await expect(page.getByTestId("agents-tool-weekly_priorities")).toContainText("limit?: 1-20");

    // Try: the default message runs and shows the message sent and the response
    await page.getByTestId("agents-tool-weekly_priorities").click();
    await page.getByTestId("agents-run").click();
    await expect(page.getByTestId("agents-sent")).toContainText('"tools/call"');
    await expect(page.getByTestId("agents-response")).toContainText('"structuredContent"');
    await expect(page.getByTestId("agents-response")).toContainText(top.id);

    // an edited message that is not JSON says so
    await page.locator("#agents-input").fill("{oops");
    await page.getByTestId("agents-run").click();
    await expect(page.getByTestId("agents-try")).toContainText(lang === "en" ? "not valid JSON" : "no es un JSON válido");

    // how to connect: the stdio config with the real path, and the HTTP address
    await expect(page.getByTestId("agents-connect")).toContainText("dist/mcp/stdio.js");
    await expect(page.getByTestId("agents-http-address")).toHaveText(/\/api\/agents$/);
    await expect(page.getByTestId("agents-data").getByRole("link", { name: "/data/summary/b0_0" })).toBeVisible();

    expect(errors).toEqual([]);
  });
}

test("the agents page keeps working when the MCP endpoint cannot be reached", async ({ page }) => {
  await page.route("**/api/agents", (route) => route.abort());
  await openPage(page, "/agents", "en");
  await expect(page.getByTestId("agents-page")).toHaveAttribute("data-state", "failed", { timeout: 30_000 });
  await expect(page.getByTestId("agents-connection")).toContainText("not connected");
  await expect(page.getByTestId("agents-connect")).toContainText("dist/mcp/stdio.js");
});
