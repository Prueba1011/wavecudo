# Tasks: model and calculation

Work in order. Mark a task done only after its check passes. Commit after each numbered task (one logical change, English subject).

- [x] 1. Set up the repository and the project
  - Initialize git on `main` with the local identity from `workflow.md`. Do not set a remote.
  - Create the Next.js (App Router) TypeScript project in this folder without overwriting `BRIEF.md`, `.gitignore`, `.env.example`, `.kiro/` or `assets/`. Strict mode. Add Vitest and fast-check. Add `cross-env` and `tsx`.
  - Add `LICENSE` (MIT) and `DATA-LICENSES.md`. Confirm `.next/` is already in `.gitignore`. Add a short `README.md` (what it is, how to run `npm run calc` and `npm test`). Later specs extend it.
  - Add `npm test` and `npm run calc` scripts (stubs that run later tasks' code), with `NODE_OPTIONS=--use-system-ca`.
  - Check: `git status` shows no secret or runtime file staged; `npm test` runs (no tests yet is fine).
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [x] 2. Define the types and the calendar
  - `src/model/types.ts` with the summary shape named in `design.md`. Write field names once here.
  - `src/model/calendar.ts`: Lima date, day arithmetic, epidemiological weeks.
  - Check: a small calc-run check later covers the new-year edge (task 13). For now, a quick script run of week 1 of 2026 = 4 Jan 2026 and week 47 = 22 Nov 2026.
  - _Requirements: 3.1, 3.2, 3.3_

- [x] 3. Load the inputs
  - `src/server/assets.ts`, `terrain-source.ts`, `weather.ts`, `data-dir.ts`, `reports-store.ts`, `env.ts` (reads `WAVECUDO_TODAY`, `WAVECUDO_OFFLINE`, `DATA_DIR`). Add the two test-only variables to `.env.example` with a comment.
  - Spanish to English mapping as in `structure.md`. Title-case place names with the exceptions. Strip school codes.
  - Terrain mosaic lookup and download into `DATA_DIR`. Never write to `assets/`.
  - Check: a script prints counts: 135 × 135 terrain, 8 pumps, 478 places, 23 basins, 3 districts, 35 seed reports copied once.
  - _Requirements: 2.1 to 2.6, 15.1, 15.2_

- [x] 4. Terrain and river
  - `src/model/terrain.ts`: 3 × 3 smoothing, river flood fill on the raw grid.
  - Check: the river mask is a connected set starting at the north row; no river cell is above 23.5 m on the raw grid.
  - _Requirements: 4.1 to 4.3_

- [x] 5. CPU water engine and mass balance
  - `src/model/water.ts`: the substep order, pumps with shares, river, per-day outputs, standing water, running totals in float64, the daily balance check.
  - `src/model/prng.ts` is not needed yet.
  - Check: a script runs the season with no reports. Balance error below 0.1 % on every day, no negative depth, and a run time inside the 30 to 40 s target. If it is much slower, optimize the loops before moving on.
  - _Requirements: 5.1 to 5.6, 6.1 to 6.3_

- [x] 6. Report corrections
  - `src/model/corrections.ts`: set, persistence 80/60/40/20, dried, containers, approximate location, "model said" capture, set and removed in the balance.
  - Check: a run with the 35 seed reports keeps the balance below 0.1 %; a hand-made single report shows its cell at the set depth that day and at least 80 % the next day.
  - _Requirements: 7.1 to 7.7_

- [x] 7. Mosquito model
  - `src/model/mosquito.ts`: traits, R0 with normalization, cohorts, daily risk, 7-day sum, the 95th percentile normalization, case delay.
  - Check: R0 maximum at 29.0 °C and 0.73 at 26 °C; peak and case-start dates on the 3 December 2026 forecast: 13 December and 29 December.
  - _Requirements: 8.1 to 8.5_

- [x] 8. Zones, levels, exposure
  - `src/model/analysis.ts` (first part): zones, weekly levels, alert and peak, per-zone water figures, exposed places and people, reference place, district.
  - Check: 5 zones high and 8 medium on 3 December 2026 (from the brief's example sentence).
  - Found: 8 medium, 6 high (zone E4 at 0.51, next to the 0.5 limit). Tracked as it.fails and reported in the hand-over.
  - _Requirements: 9.1 to 9.6_

- [x] 9. Priority, reasons, actions, report status
  - `src/model/analysis.ts` (second part): score, ordering, reasons and actions in both languages, report statuses.
  - Check: zone C4 gets the example action text in English with "Dec 10" and the right place counts; every high zone ranks above every medium one.
  - _Requirements: 10.1 to 10.3_

- [x] 10. Measurement
  - `src/model/measure.ts` and `prng.ts`: hits (alone and with earlier reports), false alarms, misses, blind-basin AUC, press places.
  - Check: 22 of 35 alone and 25 of 35 with earlier reports (± 2), AUC 0.65 ± 0.05. If off, report `expected vs found` to the user and stop. Do not tune.
  - _Requirements: 11.1 to 11.3_

- [x] 11. The 2023 replay
  - `src/model/replay2023.ts`. Store the result in `DATA_DIR/replay-2023.json`. A normal run reads it and runs the replay only when it is missing or `--2023` is given.
  - Check: warning week 11, model peak week 19, real peak week 20, 9 weeks of warning, AUC 0.56 ± 0.05, 3 of 5 press places. Same rule if off.
  - Found: model peak week 19, real 20, AUC 0.570, 3 of 5 hold. The warning is 8 March (week 10, 10 weeks of warning) instead of 18 March (week 11, 9 weeks). Tracked as it.fails and reported in the hand-over.
  - _Requirements: 12.1 to 12.5_

- [x] 12. Map layers and the summary
  - Layers and compression in `analysis.ts`; `run.ts` builds the whole summary; `summary-store.ts` writes it atomically; `scripts/calc.ts` ties it together with `--area` and `--2023`.
  - Check: `npm run calc` writes `summary-b0_0.json` under 300 KB; layer strings decode to 135 × 135 characters; a forced failure (a bad weather file in a temporary folder) keeps the previous summary.
  - _Requirements: 13.1 to 13.3, 14.1 to 14.6, 16.1 to 16.5_

- [x] 13. Behavior tests
  - `tests/helpers/` (run calc once, parse the summary), then the tests in `design.md`: expected numbers, balance, summary shape and languages, calendar edge, replay storage, property test (up to 6 cases).
  - Check: `npm test` passes with the expected numbers inside the tolerances.
  - _Requirements: 17.1 to 17.3_

- [x] 14. Hand over
  - Update `README.md` and `.env.example`. Check `git status` is clean of secrets and runtime data.
  - Tell the user the hooks `behavior-tests` and `expected-numbers` can be enabled now.
  - Report to the user: the expected-versus-found table, the summary size, the run time, the three open questions and the defaults used. Stop and wait for review.
