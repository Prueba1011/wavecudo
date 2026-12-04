---
inclusion: fileMatch
fileMatchPattern: ["src/model/**", "src/gpu/**", "scripts/**", "tests/model/**"]
---

# Model rules

Source of truth: BRIEF.md section 4 (and 5 for the summary). Re-read the paragraph you implement. Do not rebuild constants or formulas from memory.

## Invariants

- One chain, same code in browser and server: rain → water on the terrain → mosquitoes → zone summary. `src/model/` is pure TypeScript with no Node imports.
- Water scheme per substep, in this order: flows (all from the state at the start of the substep), rain, losses, pumps, river. 16 substeps per hour, 384 per day. Flow fraction 0.2 per neighbor, clipped to the water the cell has. Outside the grid the terrain is mirrored with the same water depth.
- Compute neighbor flow from the terrain difference plus the water difference (not from a large sum of terrain and water), so single precision keeps its resolution. State is `Float32Array`. The WebGPU engine must use the same operation order so the two engines agree.
- Mass balance, cumulative from the start: `rain + set − removed = on terrain + outflow + losses + pumped`. Accumulate totals in `Float64`. Check at the end of every day. Error over cumulative rain stays below 0.1 %. Every depth is 0 or more.
- Report corrections apply at the end of the report's day, after the day is simulated, to the report's cell and its 8 neighbors, skipping river cells. Persistence minimums (80, 60, 40, 20 %) and dried reports follow BRIEF.md "Reports correct the map". Store what the model said in the report's own cell before applying a report.
- The river mask comes from the raw (unsmoothed) grid. The model uses the smoothed grid.
- Mosquito cohorts: update existing cohorts first, then add the new cohort. A cell below 2 cm, or a river cell, kills all its cohorts and adds none.
- Normalizations (R0 maximum over 10–40 °C in 0.01 °C steps, maximum EFD, the 95th percentile of positive 7-day risk on every 7th cell) are computed, not hard-coded. R0 at 26 °C is 0.73 and the maximum falls at 29.0 °C. Use them as sanity checks.
- Epidemiological weeks and the Lima date come from one calendar module. Count weeks correctly across the new year.
- Zones are 17 × 17 cells named A1 to H8 (letter = column from the west, number = row from the north). The last row and column are 16 cells wide.
- Randomness: only the Park–Miller generator seeded with 12345 (blind-basin AUC). No `Math.random` in the model.
- Priority sorting: alert level first, score within the level, so every high zone ranks above every medium one.

## Expected numbers (test targets, not constants)

With today = 2026-12-03 and the stored weather backup:

| What | Expected |
|---|---|
| Worst daily balance error | below 0.1 % (about 0.0002 %) |
| City mosquito peak | 13 December, cases from 29 December (week 52), 16-day delay |
| Hits, model alone / with earlier reports | 22 of 35 / 25 of 35 (± 2) |
| Blind-basin AUC now | 0.65 (± 0.05) |
| 2023 replay | warning week 11 (18 March 2023), model peak week 19, real peak week 20, 9 weeks of warning, AUC 0.56 (± 0.05), press places wet 3 of 5 |
| Alert zones | 5 zones high and 8 more medium, the example action for C4 in BRIEF.md |
| Summary size | about 217 KB, under 300 KB |

If a number is off, report `expected vs found` to the user. Never adjust a constant to fit (see honest-numbers).
