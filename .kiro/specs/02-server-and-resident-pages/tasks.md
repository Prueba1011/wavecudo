# Tasks: server and resident pages

Spec 1 is done and `npm run calc` writes a summary. Commit after each numbered task.

- [x] 1. Server basics
  - `src/server/http.ts`, `rate-limit.ts`, `team-auth.ts`, `brigade-code.ts`, `public-files.ts`. Add `TRUST_PROXY` to `.env.example`.
  - Root layout with `Cache-Control: no-cache` on every response (route handlers and pages), fonts through `next/font`, Tabler icons 3.19.0 webfont.
  - Check: a request to `/data/...` for `.env.local`, `reports.jsonl`, `.brigade` and `..%2f` paths answers 404, also HEAD.
  - _Requirements: 2.1 to 2.4, 4.3, 4.4, 3.12_

- [x] 2. Reports API
  - `reports-validate.ts`, `GET/POST /api/reports`, the photo route, `noteReport()`.
  - Check: the validation matrix from `requirements.md` 3.1 to 3.11, with a script before the tests exist.
  - _Requirements: 3.1 to 3.12_

- [x] 3. Calculation runner and scheduler
  - `calc-worker.ts` and `calc-runner.ts` (worker thread, lock file, 900 s stop, atomic swap), `scheduler.ts`, `src/instrumentation.ts`, `GET /api/status`, `POST /api/recalculate`.
  - Build step for the worker entry with esbuild into `dist/`; in development run through `tsx`. `npm run calc` uses the same entry.
  - Check: starting the server with no summary calculates at once; a new report triggers a run 2 minutes later; a run with a broken weather file keeps the old summary and records the failure.
  - _Requirements: 4.1, 4.2, 5.1 to 5.6_

- [x] 4. Frame, language and data hooks
  - `src/ui/i18n/` (typed dictionary, provider, `useT`), `Header`, `ReportBar`, `LanguageButton`, `Loading`, `StatusLine`, `Footer`, `useSummary`.
  - Styles from `ui-design.md`: tokens as CSS variables, fonts, buttons, chips, figure captions, pull-up card.
  - Placeholder pages for `/team`, `/map3d`, `/agents`.
  - Check: switch language by `?lang=en`, by button and by browser language; refresh keeps the choice; the loading note appears after 8 s with a slowed fetch.
  - _Requirements: 1.1 to 1.7_
  - Tell the user the `two-languages` hook can be enabled once this task is done.

- [x] 5. Map foundation
  - `maps/BaseMap`, `maps/CellLayer`, `maps/ZoneLayer`, `lib/layers.ts`, `lib/zone-id.ts`.
  - Check: render today's water and mosquito layers from the real summary; compare the pixel count of class 1 against the summary's cell count (within the interpolation tolerance); river cells stay clear.
  - _Requirements: 9.1 to 9.4_

- [x] 6. Alert pieces
  - `PosterBand`, `TwoWavesChart`, `MiniTwoWaves`, level helpers, date and month formatting for both languages.
  - Check: the Home sentence for 3 December 2026 reads like the brief's example (with the stored weather: 6 zones many, 7 more quite a few, peak around December 11).
  - _Requirements: 6.1, 6.2, 8.2_

- [x] 7. Home
  - `/`: alert band, two waves, address search, GPS, area line, `WeekPlayer`, `HomeMap`, `ZoneCard`, steps, roles, footer. Remember and reopen the last zone.
  - Check: play walks the weeks and stops at "Alert"; tap opens the card; Nominatim stub returns 6 results and only those inside zones are listed.
  - _Requirements: 6.1 to 6.7, 9.5, 9.7_

- [x] 8. My zone
  - `/zone?z=E7`: all blocks in requirement 8 and the zone map with layer buttons, markers and legend. Share buttons. Fixed "Report here".
  - Check: zones with high, medium, low and none level show the right steps; a zone with no peak uses today + 7.
  - _Requirements: 8.1 to 8.10, 9.6_

- [x] 9. Report flow
  - `/report?z=E7`: all steps, the photo reduction, the queue and retry, the hand switch, the done screen.
  - Check: with a mocked camera, send each of the three types and see the report in My zone as "not verified"; switch the network off, send, switch it on and see it delivered.
  - _Requirements: 10.1 to 10.11_

- [x] 10. How it works
  - `/how-it-works`: chain, six cards, accuracy block read from the summary, automatic jobs, limits, glossary.
  - Check: every number on the page comes from the summary (grep the page source for literals like 22, 25, 0.65, 0.56, 9).
  - _Requirements: 7.1 to 7.4_

- [x] 11. Deployment files
  - `next.config` with `output: "standalone"`, `Dockerfile` (multi-stage, Node 22, includes the worker build), `docker-compose.yml`, `.dockerignore`, README sections for local run and VPS.
  - Check: `npm run build` succeeds; if Docker is available, `docker compose build` succeeds. Otherwise say so in the report.
  - _Requirements: 11.1 to 11.4_

- [x] 12. Tests
  - HTTP tests, Playwright config with `phone` and `desktop` projects, the scenarios, the i18n sweep, the console sweep. Add `npm run test:e2e`.
  - Check: `npm test` and `npm run test:e2e` pass.
  - _Requirements: 12.1, 12.2_

- [x] 13. Review with the agents and hand over (the phone-visitor and data-auditor reviews are run once, after spec 6, with one server)
  - Run `phone-visitor` with: "You live near the Plaza de Armas in Piura. Find out if mosquitoes are coming to your street and report the water on it." Fix what blocks a visitor. Put the rest in front of the user.
  - Run `data-auditor` once. Fix findings or list them.
  - Tell the user the hooks `two-languages` and `browser-scenarios` can be enabled.
  - Report: what works, test results, the open questions (five in `requirements.md`, plus the proxy question in `design.md`) and the defaults used. Stop and wait for review.
