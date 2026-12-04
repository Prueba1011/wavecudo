# Spec 1: model and calculation

Work order step 1 (BRIEF.md section 15): data loading, terrain, the CPU water engine with the balance check, the mosquito model, the summary and the 2023 replay. Check the expected numbers.

Source of truth: BRIEF.md sections 3, 4, 5 and 14 (model part), 16. This spec lists what must be true. The brief gives every formula and constant. When this spec and the brief differ, the brief wins.

Done means: `npm run calc` writes the daily summary for the main block `b0_0` and the stored 2023 result, the expected numbers hold, and `npm test` passes. There are no pages yet. The summary is the product of this step.

## Requirement 1: project and repository

**User story:** As the builder, I want a Next.js and TypeScript project in a local git repository, so the later steps have a base and every change is recorded.

1. WHEN the project is set up THE SYSTEM SHALL have a git repository on branch `main`, with no remote, and `user.name` "Cindel Vega" and `user.email` "111783841+Prueba1011@users.noreply.github.com" in the repository's local config.
2. THE SYSTEM SHALL contain an MIT `LICENSE` and a `DATA-LICENSES.md` that lists FABDEM (CC BY-NC-SA 4.0, non-commercial), Open-Meteo (CC BY 4.0), OpenStreetMap (ODbL) and the other sources of BRIEF.md section 3 with the license or terms each one states.
3. THE SYSTEM SHALL keep `.env.local`, `.brigade`, `data/runtime/`, the terrain mosaic and `.next/` out of every commit.
4. THE SYSTEM SHALL provide `npm test` and `npm run calc`. THE SYSTEM SHALL run the scripts with `NODE_OPTIONS=--use-system-ca` on Windows and Linux.
5. WHEN a variable is read by the code THE SYSTEM SHALL list it in `.env.example`.

## Requirement 2: data loading

**User story:** As the model, I want every input file read once into English-named structures, so no other code deals with Spanish field names.

1. WHEN the loader reads `relieve-fabdem.json` THE SYSTEM SHALL return a 135 × 135 grid, rows north to south, columns west to east, with the bounds and the cell size `[30.8, 30.71]`, and SHALL fail with a plain message when `z` does not hold 18,225 numbers.
2. WHEN `assets/dem/S06W081_FABDEM.tif` exists THE SYSTEM SHALL read the terrain mosaic from it. IF it is missing THEN THE SYSTEM SHALL look in `DATA_DIR`. IF it is missing there too THEN THE SYSTEM SHALL download it into `DATA_DIR` from the URL in BRIEF.md section 3 and never write to `assets/`.
3. THE SYSTEM SHALL read the weather files, the 8 pumps, the 478 places, the 23 blind basins, the 3 district outlines, the UNOSAT polygons and the two validation files, mapped to English names as `structure.md` says.
4. WHEN the runtime reports file does not exist THE SYSTEM SHALL create it from `reports-seed.jsonl` (35 reports) the first time it is needed.
5. THE SYSTEM SHALL show place names in title case, keeping I.E., IE, UGEL, ESSALUD, MINSA, DIRESA, SARE and the Roman numerals II, III and IV in capitals, and SHALL strip leading school codes ("15317 …") from reference names. Names that are only digits count a tenth when choosing a reference place.
6. THE SYSTEM SHALL read all JSON as UTF-8.

## Requirement 3: calendar

1. THE SYSTEM SHALL compute "today" in Lima time (UTC−5).
2. THE SYSTEM SHALL number epidemiological weeks Sunday to Saturday, with week 1 of 2026 starting on 4 January 2026, and SHALL count weeks correctly across the new year.
3. WHEN the weather series does not contain today THE SYSTEM SHALL use the last date before it as today.

## Requirement 4: terrain and river

1. THE SYSTEM SHALL smooth the terrain with a 3 × 3 mean, repeating edge cells at the border.
2. THE SYSTEM SHALL find the river channel on the raw grid with a 4-neighbor flood fill from the lowest cell of the north row through cells at or below 23.5 m.
3. THE SYSTEM SHALL treat river cells as "river" everywhere: water leaves there, mosquitoes do not breed there.

## Requirement 5: water engine (CPU)

1. THE SYSTEM SHALL start dry on the first day of the weather series and run to the last forecast day, 384 substeps per day (16 per hour), spreading each hour's rain over its substeps. WHEN the hourly series and the days differ in length THE SYSTEM SHALL spread a day's rain evenly as daily/24 per hour.
2. WHEN a substep runs THE SYSTEM SHALL apply, in order: flows, rain, losses, pumps, river, as BRIEF.md section 4 "Water" says. Flows use the state at the start of the substep, 0.2 of the surface difference to each of the 4 neighbors, clipped to the water the cell has, with terrain mirrored outside the grid.
3. THE SYSTEM SHALL remove (infiltration 4 mm + that day's `et0_fao_evapotranspiration`) / 384 per substep from every cell, capped at the water it has.
4. THE SYSTEM SHALL, for each day, keep the end-of-day depth, the day's highest depth (starting from the depth at the start of the day) and the water that flowed out of each cell, and SHALL mark water as standing when the end-of-day depth is 2 cm or more and the outflow that day is less than that depth.
5. WHEN a pump is active between `desde` and `hasta` (both inclusive, empty `hasta` means still working) THE SYSTEM SHALL split its flow equally among its cell and the 8 neighbors, leaving out river cells, with each cell losing at most its share per substep, limited to the water it has. Shares of several pumps on one cell add up. An unused share stays unused. Pumps outside the block are ignored. Pumps also run in the model-alone run.
6. THE SYSTEM SHALL count pumped water as removed from the model and report it as "pumped".

## Requirement 6: mass balance

1. THE SYSTEM SHALL track every liter: `rain + set − removed = on terrain + outflow + losses + pumped`, cumulative from the start, with "outflow" meaning water leaving the grid edges plus water removed by the river.
2. WHEN a day ends THE SYSTEM SHALL check that the imbalance divided by the cumulative rain is below 0.1 %, and that every depth is 0 or more. IF either check fails THEN THE SYSTEM SHALL fail the calculation and keep the previous summary.
3. THE SYSTEM SHALL record the worst daily balance error in the summary.

## Requirement 7: reports correct the map

1. WHEN a day has been simulated THE SYSTEM SHALL apply that day's reports with a precise location, inside the block and inside the simulated days, to the report's cell and its 8 neighbors, leaving out river cells. The day's highest depth becomes the larger of the model's and the set value.
2. WHEN a "water in the street" report applies THE SYSTEM SHALL set those cells to the reported depth that day and guarantee at least 80, 60, 40 and 20 % of it on the 4 following days, keeping any water the model already has above that. An exact report on a day overrides persistence. Where several persistences overlap, the larger minimum wins.
3. WHEN a "dried up" report applies THE SYSTEM SHALL set those cells to 0 that day and remove the persistence minimums of the same cells on its next 4 days.
4. WHEN a "containers" report applies THE SYSTEM SHALL leave the water as it is.
5. THE SYSTEM SHALL count reports with an approximate location (brigade GPS failed) for priorities only, and leave the map as it is.
6. BEFORE applying a report THE SYSTEM SHALL store what the model said in the report's own cell (the day's highest depth for a water report, the end-of-day depth for a dried report).
7. THE SYSTEM SHALL count "set" and "removed" water in the mass balance.

## Requirement 8: mosquito model

1. THE SYSTEM SHALL compute the eight temperature traits (a, EFD, pEA, MDR, lf, b, c, PDR) with the Brière and quadratic forms and the constants of BRIEF.md section 4, giving 0 outside (T0, Tm).
2. THE SYSTEM SHALL compute relative R0 from equation 1 with μ = 1/lf, b, c and pEA clamped to [0, 1], R0 = 0 when lf ≤ 0 or PDR ≤ 0, normalized by its maximum over 10–40 °C in steps of 0.01 °C (the maximum falls at 29.0 °C, and at 26 °C it is 0.73).
3. WHEN a day is processed THE SYSTEM SHALL, in this order: (1) IF the end-of-day depth is below 2 cm, or the cell is river, kill all the cell's cohorts before anything emerges that day, and stop for that cell; (2) otherwise update each existing cohort (progress advances MDR(T), remaining weight is multiplied by pEA(T)^MDR(T), the cumulative emerged fraction follows a smoothstep between 85 % and 115 % of development, and the cohort releases its remaining weight × the day's increase of that fraction / (1 − the fraction before the day), and is removed at 115 %); (3) add a new cohort with weight EFD(T) / max EFD (maximum over 10–40 °C in steps of 0.01 °C).
4. THE SYSTEM SHALL compute transmission risk per cell and day as emerging adults × relative R0(T), the 7-day risk as the sum over the last 7 days, and normalize it by the 95th percentile of its positive values on the days from today − 48 to the last forecast day, sampling every 7th cell (index 0, 7, 14…), at position floor(0.95 × N), or 1 when there are none. Normalized values may exceed 1.
5. THE SYSTEM SHALL compute the case delay as 2 days + 1/PDR(T) + 5.9 days, rounded to whole days, with T the mean temperature on the day of the city's highest 7-day risk in the analysis window (today − 48 days to the last forecast day; 1 March to 30 June in the 2023 replay), and set expected cases to start that many days after the city's mosquito peak from today on. IF the peak falls on the last 2 forecast days THEN THE SYSTEM SHALL flag it as "at the end of the forecast".

## Requirement 9: levels, zones and exposure

1. THE SYSTEM SHALL divide the block into 64 zones of 17 × 17 cells (the last row and column 16 cells), named A1 to H8, and keep only zones with at least one land cell.
2. THE SYSTEM SHALL compute the weekly zone value (sum of the daily risk of its cells over the simulated days of that week), normalize by the highest zone-week among the visible weeks (weeks whose first simulated day falls between today − 54 and the last forecast day), round to 0.01, and assign levels: "alto" at 0.5 or more, "medio" at 0.15 or more, "bajo" above 0.02, otherwise "ninguno".
3. THE SYSTEM SHALL compute each zone's alert as its highest value over the current week and the next 2, and its mosquito peak as the day of its highest 7-day risk from today on.
4. THE SYSTEM SHALL compute per zone: hectares with water by day, deepest water by day (the value at position floor(0.98 × N) − 1, from 0, among the day's highest depths of the zone's N non-river cells sorted from shallow to deep), days in a row (the same position among the cells' current runs), mosquitoes by week, exposed places from today to 14 days ahead (two places with the same name, ignoring case, within 150 m count once: the first in the file stays, with the larger of the two student counts and its own people count), its reports with what the model said before, its pumps, center, bounds, district (the polygon containing its center) and reference place.
5. THE SYSTEM SHALL mark a place exposed on a day when the day's highest depth is 10 cm or more in any non-river cell of the 5 × 5 cells around it, or when the normalized 7-day risk is 0.3 or more in any of the 7 × 7 cells around it, the mosquito test applying only from the day the city's 7-day risk first reaches 10 % of its season maximum.
6. THE SYSTEM SHALL count people per place as students when known (else 150), health centers 300 (category II or III from `detalle`: 2,000), universities 3,000, markets 1,500.

## Requirement 10: priority, reasons, actions and report status

1. THE SYSTEM SHALL compute the score `3 × min(M, 1.5) + min(A, 60) / 30 + log10(1 + people) / 2 + 0.3 × min(reports, 5) + 0.2 × min(containers, 10)` as BRIEF.md section 4 defines M, A, people, reports and containers, and SHALL sort by alert level (high, medium, low, none) and by score inside each level.
2. THE SYSTEM SHALL write each zone's reasons and one action in Spanish and in English from the same numbers, with the thresholds, the order and the deadline rule of BRIEF.md section 4. WHEN the date is 3 December 2026 THE SYSTEM SHALL give zone C4 the action "Remove breeding sites and fumigate before Dec 10; warn 4 schools, 2 universities or institutes and 1 market" (and its Spanish pair).
3. THE SYSTEM SHALL give every report one status, checked in this order: in doubt, expired, confirmed, not verified, with the 200 m, ±1 day, 3-day and 7-day rules of BRIEF.md section 4.

## Requirement 11: measurement

1. WHEN the corrections exist THE SYSTEM SHALL also run the model alone (pumps, zero reports) and count, over the judged reports (puddle and dried, precise location, inside the block, inside the simulated days), hits, false alarms and misses in each report's own cell, for the model alone and for the run corrected with earlier reports (read before that day's own corrections). Expected on 3 December 2026: 22 of 35 alone and 25 of 35 with earlier reports (± 2).
2. THE SYSTEM SHALL score each blind basin as the longest run of consecutive days with end-of-day water of 2 cm or more in the model-alone run, from the first day to today, in any cell within a disk of radius 3 cells, and compute the AUC against 3,000 random non-river cells from a Park–Miller generator seeded with 12345 (ties count half). Expected 0.65 ± 0.05.
3. THE SYSTEM SHALL count a 2026 press place as wet when the day's highest depth is 2 cm or more in its 3 × 3 cells on the event day ± 1.

## Requirement 12: the 2023 replay

1. WHEN the replay is asked for THE SYSTEM SHALL simulate 15 January to 30 June 2023 from dry ground with rain alone (zero reports, zero pumps), and measure in the window 1 March to 30 June.
2. THE SYSTEM SHALL define the warning as the first day in the window on which the city's 7-day risk reaches 25 % of its peak, and use mosquitoes starting 21 days after standing water reaches half its maximum for the exposure test.
3. THE SYSTEM SHALL count a press place as wet when its 3 × 3 cells hold water 3 or more days in a row, and count basin runs up to 30 June.
4. THE SYSTEM SHALL store the result once and read it from storage afterwards. Expected: warning in week 11 (18 March 2023), model peak in week 19, real peak in week 20, so 9 weeks of warning and a peak 1 week early, AUC 0.565 ± 0.01, press places wet 3 of 5.
5. WHEN `npm run calc -- --2023` runs THE SYSTEM SHALL redo the replay.

## Requirement 13: map layers

1. THE SYSTEM SHALL write, for today and for each visible week with simulated days, one character per cell: water as the number of cutoffs (0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5 m) the depth reaches (0 to 9), mosquitoes as `min(9, round(v × 9))`, river cells as `r`.
2. THE SYSTEM SHALL use the day's highest depth for today's layer and the week's highest depth for a week layer, and the normalized 7-day risk at its highest from today to today + 14 (today) or over the week's simulated days (week).
3. THE SYSTEM SHALL compress week layers, replacing runs of 4 or more zeros with `.length.` in base 36.

## Requirement 14: the daily summary

1. THE SYSTEM SHALL write one JSON summary per block with the content listed in BRIEF.md section 5, English field names, and Spanish and English texts where the brief says so.
2. THE SYSTEM SHALL keep the summary under 300 KB (about 223 KB expected).
3. THE SYSTEM SHALL write the summary atomically, so a reader sees the old or the new file, never half of one.
4. WHEN a calculation fails THE SYSTEM SHALL keep the previous summary.
5. THE SYSTEM SHALL record in the summary who ran the calculation, the seconds it took, the reports used and the worst balance error.
6. THE SYSTEM SHALL keep summaries keyed by block id from the start, so a second block (spec 6) needs no change to the format.

## Requirement 15: weather

1. WHEN a calculation starts THE SYSTEM SHALL request the live Open-Meteo forecast (the URL in BRIEF.md section 3) with a 20 s timeout, save the response in `DATA_DIR`, and use it.
2. IF the live request fails or times out THEN THE SYSTEM SHALL use the last saved response, and if there is none, the backup `assets/data/clima-ahora.json`.
3. THE SYSTEM SHALL state the rain source in both languages in the summary.

## Requirement 16: the `calc` command

1. WHEN `npm run calc` runs THE SYSTEM SHALL run one calculation for the main block and write its summary.
2. WHEN `npm run calc -- --2023` runs THE SYSTEM SHALL redo and store the 2023 replay.
3. WHEN `npm run calc -- --area <id>` runs THE SYSTEM SHALL run the calculation for that block (the block registry arrives in spec 6, so before then only `b0_0` is accepted, with a clear message for other ids).
4. THE SYSTEM SHALL support pinning "today" and the offline mode for tests (open question 1).
5. THE SYSTEM SHALL take about 30 to 40 s for a run on the CPU.

## Requirement 17: tests for this step

1. THE SYSTEM SHALL have Vitest tests that run `npm run calc` against the stored weather and check, through the summary: the balance error below 0.1 % every day and every depth at 0 or more, with reports, persistence and pumps; the expected numbers of requirements 11 and 12; the C4 action text; the summary size.
2. THE SYSTEM SHALL have a property-based test (fast-check) where random sequences of reports (water, dried, containers, approximate) keep the balance below 0.1 % and every depth at 0 or more.
3. THE SYSTEM SHALL have small behavior checks, through `calc`, for the calendar edges (week across the new year) and the report status order.

## Open questions

1. **Pinning the clock and the network in tests.** The brief fixes the expected numbers to 3 December 2026 and the stored weather, but names no way to pin them. Default: two test-only environment variables, `WAVECUDO_TODAY` (a `YYYY-MM-DD` Lima date) and `WAVECUDO_OFFLINE=1` (skip live requests, use the backup). Both go in `.env.example` under a "tests only" comment.
2. **Float32 state.** The brief says the WebGPU engine "must give the same result as the CPU", and WGSL has no float64. Default: the CPU engine stores the state in `Float32Array` with the same operation order as the shader, totals in float64. If the expected numbers move noticeably with float32, report it.
3. **Property tests cost.** Each generated case is a full calculation of 30 to 40 s. Default: at most 6 cases, run in parallel in separate temporary `DATA_DIR` folders.
