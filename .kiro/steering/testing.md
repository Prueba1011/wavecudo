---
inclusion: fileMatch
fileMatchPattern: ["tests/**", "e2e/**", "playwright.config.*", "vitest.config.*"]
---

# Testing rules

Source: BRIEF.md section 14.

- **Behavior only, through public interfaces.** Pages in a real browser, HTTP routes with `fetch` against a running server, MCP tools called as a client would (stdio and HTTP), and the `npm run calc` command with the summary it writes. No imports from `src/` internals, no snapshots, no assertions on implementation details.
- **Folders.** `tests/` for Vitest (the hook script fingerprints `src/`, `tests/` and `e2e/`), `e2e/` for Playwright. Phone project 375 × 812 and desktop project 1366 × 900.
- **Isolated state.** Each test run uses a temporary `DATA_DIR` and starts its own server on a free port. A test never touches `data/runtime/` or `assets/`.
- **Fixed clock and offline.** Tests run with today = 2026-12-03 and without live network, so the stored weather backup applies. The way to pin them is the open question in spec 1 (default: the test-only variables `WAVECUDO_TODAY` and `WAVECUDO_OFFLINE`).
- **Stubs.** Firecrawl, Nominatim, Open-Meteo, map tiles and the STAC catalog are local stubs. The camera and GPS are mocked in Playwright. Never call a live service. Never call Firecrawl live from a test.
- **Expected numbers** from BRIEF.md section 4 are asserted with the tolerances the brief gives (± 2 hits, ± 0.01 AUC). Do not widen a tolerance to make a test pass.
- **One calculation, shared.** The test run does one calculation of the stored weather in a global setup and every test that reads the 3 December summary shares it. A test starts another calculation only when its input differs (other reports, other weather, another today).
- **Property-based tests** (fast-check): random sequences of reports (water, dried, containers, approximate) keep the mass balance below 0.1 % and every depth at 0 or above. Keep the number of runs small, because each run is a full calculation.
- **Every page** is checked in English and in Spanish for untranslated interface text, and for an empty browser console (no errors).
- A failing test is investigated, not deleted or loosened. If the failure shows a model problem, report it to the user.
