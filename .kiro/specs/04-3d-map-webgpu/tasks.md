# Tasks: 3D map with the WebGPU engine

Specs 1 to 3 are done. Commit after each numbered task. Check library APIs (three.js 0.170.0, geotiff.js 2.1.3, WebGPU) with the context7 server before using them.

- [x] 1. Extract the season setup
  - `src/model/sim-season.ts` already has `runSeason` (spec 1), written as one function. Split its set-up out of it: day list, hourly rain, ET0 per day, pump shares, correction schedule with persistence folded in. Make `runSeason` use the parts, so server and browser share one source.
  - Check: `npm test` and `npm run calc` give the same numbers as before the change.
  - _Requirements: 3.3, 3.6_

- [x] 2. Public inputs for the page
  - Add the saved weather response and the validation files to the `/data/...` allow-list. Add loaders in `src/ui/map3d/` using the shared mappers.
  - Check: the page's loaders return the expected counts (135 × 135, 8 pumps, 478 places, 23 basins).
  - _Requirements: 2.1 to 2.3_

- [x] 3. CPU engine in a worker
  - `cpu-worker.ts`, `engine.ts` interface, progress messages.
  - Check: with `?engine=cpu` the result equals `npm run calc` for today's depths (same arrays, within float tolerance).
  - _Requirements: 3.7, 4.3_

- [x] 4. WebGPU engine
  - Built and compiles; the check on a real GPU is pending the user's manual ?test check in Chrome.
  - `water.wgsl.ts`, `water-gpu.ts`: buffers, flows kernel, update kernel, pumps, river, reduction, corrections pass, readback.
  - Check: on a machine with a GPU, `?test` shows a largest depth difference of 2 mm or less, zero zones with a different level, equal hit counts (alone and with earlier reports), and both balances below 0.1 %. If any line differs, find the first day where it starts and compare the two operation orders. Do not widen the 2 mm or relax the other two conditions. Ask the user if it cannot be closed.
  - _Requirements: 3.1 to 3.6, 3.8_

- [x] 5. Series and the mosquito chain
  - `series.ts`: daily hectares, standing water, zones with many mosquitoes, city risk, exposed places, cases by day, days to peak, weeks of warning (2023).
  - Add the model-alone run in Now mode and compute hits and zone levels in the browser (requirement 4.4).
  - Check: Now today values match the summary within 1 %; the browser's hit counts match the summary's; 2023 mode shows 9 weeks of warning.
  - _Requirements: 4.1 to 4.4, 8.1, 8.2_

- [x] 6. Scene
  - Renderer, terrain mesh and shading, streets texture, water layer with the opacity formula, camera controls, "Starting view".
  - Check: the water appears only where depth is 2 cm or more and never on the river; streets stay visible under it.
  - _Requirements: 5.1 to 5.3, 5.5, 5.7_

- [x] 7. Second wave visuals
  - Hatch, particles (1,400), the 0.55 water opacity during the second wave.
  - Check: they appear only in the second-wave range of the timeline.
  - _Requirements: 5.3, 5.4_

- [x] 8. Layers, pins and overlays
  - Layer panel and legend; pumps, schools and health, UNOSAT, press places and basins (green when wet), districts, reports pins.
  - Check: the colors in the legend equal the colors on the map; default layers are streets, zones and pumps.
  - _Requirements: 5.6, 6.1 to 6.3_

- [x] 9. Timeline and chart
  - Play, pauses and banners, slider, SVG chart, mode switch, label switch, `?day=`.
  - Check: play runs 5 days per second and pauses 2.6 s at today (Now) or at "three weeks later" (2023).
  - _Requirements: 7.1 to 7.6_

- [x] 10. Side panel
  - All blocks of requirement 8, balance and engine label, `?test` comparison.
  - Check: the numbers follow the slider; the engine label says GPU or CPU correctly.
  - _Requirements: 8.1 to 8.4, 1.2_

- [x] 11. Radar
  - Inspect the live GFM catalog once. `radar-catalog.ts`, the radar layer, the passes list, the team Updates row.
  - Check: with the catalog stubbed, the layer and the row show a pass; with the stub failing, both say why and the page works.
  - _Requirements: 6.4, 10.1_

- [x] 12. New reports
  - Poll every 15 s, `BroadcastChannel` message from the report page, re-simulation, list flash.
  - Check: post a report from another page during the map's life; the season is simulated again.
  - _Requirements: 9.1, 9.2_

- [x] 13. Tests
  - Playwright scenarios of requirement 11, the `webgpu` project, the stubs.
  - Check: `npm run test:e2e` passes; the GPU scenario is skipped with a message when there is no adapter.
  - _Requirements: 11.1 to 11.4_

- [x] 14. Hand over
  - Run `data-auditor`. Update README (the 3D page, `?test`, `?engine=cpu`, `?day=`).
  - Not done: `data-auditor` runs once at the end of spec 6, over specs 4 to 6. The GPU versus CPU numbers come from the user's manual `?test` check in Chrome.
  - Report: the GPU versus CPU results (largest depth difference, zones with a different level, hit counts), the remaining open questions, the decisions to confirm in `design.md`. Stop and wait for review.

## Property tests

Part of task 13. Each test names its property from `design.md`.

- [x] 13.1 Property test for Property 1: the GPU engine gives the CPU result. _Validates: Requirements 3.3, 3.6_
  - Checked by hand on 4 December 2026 with `/map3d?test` in a browser with a hardware WebGPU adapter: largest end-of-day depth difference 0.027 mm (day 2026-11-20, row 33, column 115; the limit is 2 mm), 0 zones with another level, hits 22 and 25 of 35 on both engines, worst daily balance 0.0003 % on the GPU against 0.0002 % on the CPU (the limit is 0.1 %), run times GPU 2.5 s and CPU 18.2 s. The automated scenario runs with E2E_GPU=1 in such a browser.
- [x] 13.2 Property test for Property 2: the GPU keeps the mass balance. _Validates: Requirements 3.5_
  - Checked by hand on 4 December 2026 with `/map3d?test` in a browser with a hardware WebGPU adapter: largest end-of-day depth difference 0.027 mm (day 2026-11-20, row 33, column 115; the limit is 2 mm), 0 zones with another level, hits 22 and 25 of 35 on both engines, worst daily balance 0.0003 % on the GPU against 0.0002 % on the CPU (the limit is 0.1 %), run times GPU 2.5 s and CPU 18.2 s. The automated scenario runs with E2E_GPU=1 in such a browser.
- [x] 13.3 Property test for Property 3: the browser chain matches the server. _Validates: Requirements 4.3, 4.4_
  - Written as the browser scenario "the page computes the water on the CPU and today's figures match the summary" (e2e/map3d.spec.ts): each case simulates a whole season in the browser, so one case per run.
- [x] 13.4 Property test for Property 4: water is drawn only where there is water. _Validates: Requirements 5.3_
  - Written as the browser scenario "the scene draws water only where it is 2 cm deep, with the second wave later" (e2e/map3d.spec.ts).
- [x] 13.5 Property test for Property 5: the side panel follows the slider. _Validates: Requirements 7.5, 8.1_
  - Written as the browser scenarios "the day slider changes the figures of the side panel, and they match the summary" and "?day= opens that day" (e2e/map3d.spec.ts).
