# Spec 4: 3D map with the WebGPU engine

Work order step 4 (BRIEF.md section 15): the 3D map with the WebGPU engine.

Source of truth: BRIEF.md sections 4 (Water, Pumps, Mass balance, Reports correct the map, Mosquitoes, Exposed places), 6 ("3D map"), 12 ("Night"), 13, 14 (GPU and CPU agree). Specs 1 and 2 must be done, spec 3 is useful (the Updates radar row).

Done means: `/map3d` shows the terrain in 3D with water and mosquitoes moving on a timeline, the water computed in the browser on the GPU, a CPU fallback, a `?test` mode that compares the two, and both modes (Now and 2023).

## Scope decisions

- The block selector and `+ see another part` link belong to spec 6. The page loads the terrain of one block through a function that takes a block id (default `b0_0`), and shows the block name in the header.
- The page runs the water in the browser for the whole weather record, with the report corrections and the pumps (Now), or the rain alone (2023). It runs the mosquito model in the browser from the water it computed, using the shared `src/model/` code.
- The 3D page reads the summary only for comparison ("Is the model right?", today's numbers) and for zone names and exposed places. The timeline numbers come from the browser's own simulation.

## Requirement 1: page frame

1. THE SYSTEM SHALL build `map3d` as an atlas page: cream header, side panel and timeline, with only the map at night, framed like a screen with a 2 px ink border and a hard 5 px ink shadow.
2. THE SYSTEM SHALL show the shared header without its own link, plus the mode switch, the engine label and the block name.
3. THE SYSTEM SHALL load three.js 0.170.0 with `next/dynamic(..., { ssr: false })`, and show "Loading…" with the 8 s rule of spec 2.
4. THE SYSTEM SHALL show all texts in both languages.

## Requirement 2: inputs

1. THE SYSTEM SHALL read from public routes: the block's terrain, the weather record (the last saved live response for Now, `clima-piura-2023.json` for 2023), the pumps, the places, the reports (`GET /api/reports`), the UNOSAT polygons, the blind basins, the district outlines, the validation files and the summary.
2. THE SYSTEM SHALL add the saved weather response and the validation files to the public allow-list (spec 2).
3. THE SYSTEM SHALL use the same loaders and mapping to English names as the server (`src/model/` mappers).

## Requirement 3: the water engine on the GPU

1. WHEN WebGPU is available THE SYSTEM SHALL run the water scheme of BRIEF.md section 4 in a WGSL compute shader: the same substep order (flows, rain, losses, pumps, river), 384 substeps per day, 0.2 flow fraction, mirrored terrain outside the grid, pumps with shares, river removal.
2. THE SYSTEM SHALL run the whole weather record in the browser: Now = 92 past days + 16 forecast days from dry ground; 2023 = 15 January to 30 June 2023 with zero reports and zero pumps.
3. THE SYSTEM SHALL apply the report corrections at the end of each day on the GPU (set, persistence minimums, dried), with the same rules as spec 1.
4. THE SYSTEM SHALL keep per day the end-of-day depth, the highest depth and the outflow, and read them back once when the season ends.
5. THE SYSTEM SHALL track the mass balance the same way as the CPU (`rain + set − removed = on terrain + outflow + losses + pumped`) and show the worst daily error, which must stay below 0.1 %.
6. THE SYSTEM SHALL give the same result as the CPU engine, meaning all three of: the largest end-of-day depth difference over all cells and days is 2 mm or less; every zone has the same level (high, medium, low, none) in the current week and in each of the next 2 weeks; and the hit counts of the model alone and with earlier reports are equal. The 2 mm limit, and the other two conditions, SHALL NOT be loosened to make a run pass (see open question 1).
7. WHEN WebGPU is missing, or `?engine=cpu` is given, THE SYSTEM SHALL use the CPU engine of spec 1 and say so in the engine label and in the side panel. The page SHALL stay responsive while the CPU engine runs (a Web Worker).
8. WHEN `?test` is given THE SYSTEM SHALL run both engines and show the comparison: the largest depth difference (with its day and cell), the number of zones whose level differs, the hit counts of each engine (alone and with earlier reports), the balance of each, and the run times, each line marked as agreeing or not.

## Requirement 4: the mosquito chain in the browser

1. THE SYSTEM SHALL run the mosquito model of spec 1 on the water the GPU computed (cohorts, risk, 7-day risk, normalization), with the weather record's temperatures.
2. THE SYSTEM SHALL compute per day: hectares with water, standing water, zones with many mosquitoes, the city 7-day risk, and the exposed places.
3. IN Now mode THE SYSTEM SHALL give numbers that match the summary's today values (hectares with water, zones with many mosquitoes) within 1 %, and the summary's hit counts within the tolerance of spec 1. A mismatch SHALL be shown in "Is the model right?" and not hidden.
4. IN Now mode THE SYSTEM SHALL also run the model alone (pumps, zero reports) on the same engine, and compute the hits alone and with earlier reports, the false alarms and the misses, and each zone's level, with the shared src/model/ code (measurement and analysis of spec 1), so the two engines can be compared on these results and not only on depths.

## Requirement 5: the scene

1. THE SYSTEM SHALL draw the terrain in 3D (three.js) tinted by height (low ground dark) and hill-shaded with light from the northwest.
2. THE SYSTEM SHALL draw the streets of Esri World Dark Gray Base (tiles `…/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, zoom 16, a 2048 px texture), with `contrast(1.6) brightness(1.05)`, blended with `screen` over the shaded relief, with the Esri attribution.
3. THE SYSTEM SHALL draw water glowing cyan with additive blending (about `#1f9eff` shallow to `#52ebff` deep), only where depth is 2 cm or more and not on the river, with opacity `min(0.62, 0.22 + depth_m/0.6) × 0.9` (× 0.55 during the second wave).
4. DURING the second wave THE SYSTEM SHALL draw fuchsia hatching on the ground and 1,400 small fuchsia particles rising where mosquitoes hatch.
5. THE SYSTEM SHALL start the camera close and tilted. Drag turns, wheel or pinch zooms, right-click or two fingers move, and a "Starting view" button resets it, with the help line on the map (on screens of 820 px or less only the button).
6. THE SYSTEM SHALL provide "Layers" and "Legend" as folding panels (layers open on desktop, folded on phones).
7. THE SYSTEM SHALL keep the framing smooth (about 30 frames per second on a mid-range phone is the aim) and resize with the window.

## Requirement 6: layers

1. THE SYSTEM SHALL provide these layers, on by default: streets, zones, pumps; and off by default: reported flooding (UNOSAT polygons, press places and blind basins as diamonds, green when the model wets them), satellite radar (GFM), dengue by district (Now), schools and health (with universities and markets).
2. THE SYSTEM SHALL draw the pumps (Now) in `#50e68c`, press places and markets in `#ffb347`, dengue districts as a red fill `rgba(220,30,60,.04–.18)` with a dashed `#c2362b` border, in the same colors on the map and in the legend.
3. THE SYSTEM SHALL always show reports in Now mode as 3D pins: blue cylinders by depth, white cones for dried, amber cones for containers.
4. THE SYSTEM SHALL read the satellite radar from the Copernicus Global Flood Monitoring STAC catalog `https://stac.eodc.eu/api/v1`, collection `GFM`, with geotiff.js, and list the passes in the side panel. IF the catalog or a pass cannot be read THEN the layer SHALL say so and the rest of the page SHALL keep working.

## Requirement 7: timeline

1. THE SYSTEM SHALL show a timeline from today − 48 days to the end of the forecast in Now, and 1 March to 30 June 2023 in 2023 mode.
2. THE SYSTEM SHALL provide a play button that runs 5 days per second and pauses 2.6 s with a banner at today ("today · what follows is forecast") or, in 2023, at the second wave ("three weeks later").
3. THE SYSTEM SHALL provide a day slider over a chart of rain, standing water, mosquitoes and the real dengue cases (amber dashed: the department in Now, Piura district in 2023), on paper with the atlas inks.
4. THE SYSTEM SHALL switch the label from "FIRST WAVE · THE WATER" to "SECOND WAVE · THE MOSQUITO" (plus " · forecast" after today).
5. WHEN `?day=YYYY-MM-DD` is given THE SYSTEM SHALL open that day.
6. THE SYSTEM SHALL provide the modes "Now · El Niño 2026" and "2023 · check".

## Requirement 8: side panel

1. THE SYSTEM SHALL show, following the slider's day: hectares with water, days of the longest puddle, zones with many mosquitoes (zones with container weight of 3 or more also count).
2. THE SYSTEM SHALL show, fixed per simulation: days from today to the mosquito peak (Now) or weeks of warning before the 2023 case peak (2023).
3. THE SYSTEM SHALL show what is happening now (Now), places with many people, reports (with a link to the photo), "Is the model right?", a zone-by-week calendar of the top 12 zones, the satellite radar passes, and the water balance with the engine used and its run time (with `?test`, also the GPU-versus-CPU comparison).
4. THE SYSTEM SHALL use emojis in the side panel lists as the brief allows.

## Requirement 9: new reports

1. THE SYSTEM SHALL check for new reports every 15 s, and announce a new report between open tabs of the app.
2. WHEN a new report arrives THE SYSTEM SHALL simulate the season again, then flash the reports list.

## Requirement 10: the team page radar row

1. THE SYSTEM SHALL replace the "not connected yet" radar row in Health team Updates with the latest pass found over the block (date, source) and its water hectares, or the reason it could not read it.

## Requirement 11: tests for this step

1. THE SYSTEM SHALL have a Playwright scenario for `?test` in a browser with WebGPU (skipped, with a message, when no GPU adapter exists): the largest depth difference between GPU and CPU is 2 mm or less, zero zones differ in level, the hit counts are equal, and both balances are below 0.1 %.
2. THE SYSTEM SHALL have Playwright scenarios that run with `?engine=cpu` (works in any browser): the page loads, the timeline plays and pauses at today, the day slider changes the side panel numbers, a mode switch loads 2023 and shows the weeks of warning, `?day=` opens a day, a new report posted during the page's life triggers a new simulation, and the console stays free of errors.
3. THE SYSTEM SHALL have the same text sweep as other pages for both languages.
4. THE SYSTEM SHALL stub Esri tiles, OpenStreetMap tiles and the STAC catalog in tests.

## Open questions

1. **(Closed.)** Tolerances fixed by the user: GPU versus CPU agree when the largest end-of-day depth difference is 2 mm or less, every zone has the same level, and the hit counts are the same. Both balances stay below 0.1 %. The browser's today numbers match the summary within 1 % (our default, kept).
2. **Which GFM asset and the CORS.** The brief names the catalog and the reader but not the asset or whether the catalog allows browser requests. Default: inspect the live catalog once at the start of the task, use the flood extent asset, and if the browser is blocked, say so in the layer and in the Updates row (no server proxy, because the brief does not list one).
3. **WebGPU in the test browser.** Default: the GPU scenario runs only on a machine with a GPU adapter and is skipped otherwise. The CPU scenarios cover the page in every environment.
