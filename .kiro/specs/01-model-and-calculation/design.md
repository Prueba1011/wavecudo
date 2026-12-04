# Design: model and calculation

Source: BRIEF.md sections 3 to 5. Steering: `structure.md`, `model-rules.md`, `honest-numbers.md`.

## Overview

A pure TypeScript model in `src/model/` turns inputs (terrain, weather, pumps, places, reports) into one summary. Node-only code in `src/server/` loads the inputs, runs the model and writes the summary. `scripts/calc.ts` is the command. The same model modules run in the browser in spec 4.

```
assets/data/*  ─┐
reports file   ─┼─► src/server/inputs.ts ─► src/model/run.ts ─► summary object ─► src/server/summary-store.ts ─► DATA_DIR/summary-<area>.json
weather (live) ─┘                                  │
                                                   └─► replay2023 ─► DATA_DIR/replay-2023.json
```

## Modules

| Module | Role |
|---|---|
| `src/model/types.ts` | Types: `Grid`, `Weather`, `Pump`, `Place`, `Report`, `DaySeries`, `Summary`, `Zone`. English names only. |
| `src/model/calendar.ts` | Lima date, day arithmetic on `YYYY-MM-DD` strings, epidemiological week and its start date, week-of-year across new year. |
| `src/model/terrain.ts` | 3 × 3 mean smoothing with repeated edges, river flood fill on the raw grid. |
| `src/model/water.ts` | CPU engine. Class `WaterEngine` with `stepDay(day)`; holds `water`, `riverMask`, pump shares, running totals, per-day outputs. |
| `src/model/corrections.ts` | Apply reports to the engine at end of day: set, persistence minimums, dried, the "model said" capture. |
| `src/model/mosquito.ts` | Trait functions, R0 and its normalization, cohorts per cell, risk and the 7-day sum. |
| `src/model/analysis.ts` | Zones, weekly levels, exposure, priority, reasons and actions (es and en), report status, map layers, layer compression. |
| `src/model/measure.ts` | Hits, basin AUC, press places. |
| `src/model/prng.ts` | Park–Miller generator (seed 12345). |
| `src/model/replay2023.ts` | The 2023 replay and its measurements. |
| `src/model/run.ts` | `runBlock(inputs, options)` runs the engine over the season and returns the summary. |
| `src/server/assets.ts` | Reads `assets/data/*`, maps Spanish to English, title-cases names. |
| `src/server/terrain-source.ts` | Terrain file, mosaic lookup (`assets/dem`, then `DATA_DIR`, then download). |
| `src/server/weather.ts` | Live fetch with 20 s timeout, saved copy, backup fallback. |
| `src/server/data-dir.ts` | `DATA_DIR` resolution, `writeAtomic`, JSONL helpers, lock file helpers (used by spec 2). |
| `src/server/reports-store.ts` | Runtime reports file; first-run copy of the seed. |
| `src/server/summary-store.ts` | Atomic summary write and read. |
| `scripts/calc.ts` | Parses `--area`, `--2023`; runs; prints one line with seconds and balance. |

## Key decisions

**One engine, one operation order.** The water step is written once as a function over typed arrays. The state is `Float32Array` (`water`, terrain `z`). Edge differences between neighbors are precomputed once as `dz` (float32) so the loop computes `dz + (w_i − w_j)`, not `(z_i + w_i) − (z_j + w_j)`. The WGSL shader in spec 4 repeats the same order. Totals (rain, losses, pumped, outflow, set, removed) accumulate in `Float64`.

**Substep structure.** For each day: build 24 hourly rain values (from the hourly series, or daily/24), 16 substeps per hour, daily ET0 from the day's value. Loop: flows into a scratch array of net change, then add rain, losses, pumps, river, each as a pass with its own accounting. Flows read only the start-of-substep `water`.

**Per-day outputs.** `endDepth`, `maxDepth` (initialized from the start-of-day depth), `outflow` per cell, kept as `Float32Array` per day, plus derived counts. 108 days × 18,225 cells × 3 arrays × 4 bytes ≈ 24 MB. This is fine on the server.

**Corrections.** `corrections.ts` mutates the engine after `stepDay`, in the order of the day's reports (by received time, then id, so the result is deterministic). Persistence is a `Float32Array` of minimums per future day. A minimum applies as `water = max(water, minimum)` at the end of that day; the added water counts as "set". Dried removes water (counts as "removed") and clears minimums for the cells. This follows BRIEF.md "Reports correct the map".

**Model-alone run.** Same engine with `reports = []` and the same pumps. The run with earlier reports reads each day's corrections before applying that day's own. Both are cheap compared with the main run. Order of runs: model-alone first, main run second.

**Mosquitoes.** A cohort's progress and survival depend only on the temperatures after its birth day, so they are the same in every cell. The model keeps one table of emergence by birth day and day (with the cohort's remaining weight released as the brief describes) and, per cell, only the day its current wet run began. This is the brief's cohort rule computed once per birth day, not once per cell. The traits are pure functions of T. The normalizers (R0 max, EFD max) are computed once at module load by scanning 10–40 °C at 0.01 °C.

**Risk normalization.** The 95th percentile uses a sorted copy of positive 7-day values of every 7th cell (cell index in row-major order) over days today − 48 to the end of the forecast. Position `floor(0.95 × N)`, clamped to `N − 1`.

**Zone model.** Zone `(col, row)` covers cells `[17·col, min(135, 17·col+17))` in each axis. Letters A–H for columns west to east, numbers 1–8 for rows north to south. The district of a zone is found by a point-in-polygon test of its center against the three MultiPolygons.

**Texts.** Reasons and actions are built from templates with the zone's numbers. Each template exists in `es` and `en` in `analysis.ts` (`texts.ts`). Dates in texts use a short month name per language ("Dec 10" in English, "10 dic" in Spanish). Place lists name the kind in plural by count ("4 schools, 2 universities or institutes and 1 market").

**Summary shape.** A top-level object with `version`, `generatedAt`, `today`, `epiWeek`, `terrain`, `engine`, `area`, `grid`, `days`, `rain`, `forecast`, `dengue`, `measurement`, `weeks`, `zones`, `layers`, `pumps`, `replay2023`, `calculation`. Section 5 of the brief lists the content. Fix the field names in `types.ts` as the first task, because specs 2 to 5 read them. Layers use the compressed string format. Keep arrays of numbers small (round to 0.01 or 1 mm where the brief allows) to stay under 300 KB.

**Files in `DATA_DIR`.**

| File | Content |
|---|---|
| `summary-b0_0.json` | the daily summary of the block (key = block id) |
| `replay-2023.json` | the stored 2023 result |
| `weather-now.json` | the last live weather response |
| `reports.jsonl` | runtime reports, English keys, created from the seed on first use |
| `dem/S06W081_FABDEM.tif` | the mosaic when downloaded |

The seed is converted to English keys when it is copied. The brief says "copies"; the content is the same.

**Performance.** About 755 million cell-substeps for 108 days. Use flat typed arrays, no per-cell objects, no allocations inside the substep loop, and an interior loop without boundary tests (border cells handled in separate loops with the mirrored terrain). Target 30 to 40 s.

**Pinning for tests.** `WAVECUDO_TODAY` overrides the Lima date, `WAVECUDO_OFFLINE=1` skips the live request. Both are read in one place (`src/server/env.ts`).

## Failure handling

- A failed calculation throws before the store writes anything. The previous summary stays.
- Balance error above the limit, a negative depth or a non-finite value stop the run with a Spanish message and the day that failed.
- A missing terrain tile that cannot be downloaded fails with a Spanish message.

## Testing strategy

All tests go through `npm run calc` and the summary it writes. A shared helper in `tests/helpers/` runs the command once with a temporary `DATA_DIR`, `WAVECUDO_TODAY=2026-12-03` and `WAVECUDO_OFFLINE=1`, and caches the parsed summary for the whole test run.

| Test | Checks |
|---|---|
| `calc-expected-numbers` | requirements 11 and 12 numbers with the brief's tolerances; peak date and case start; levels count; C4 action |
| `calc-balance` | worst error below 0.1 %, depths non-negative (reads `calculation`), with the seed reports and pumps |
| `calc-summary` | size under 300 KB; both languages present in reasons, actions and totals; layer strings decode to 135 × 135 |
| `calc-property` | fast-check, up to 6 sequences of random reports, separate temporary folders |
| `calc-calendar` | week across the new year, today fallback (through weather files) |
| `calc-replay` | `-- --2023` writes the result; a second normal run reads it without redoing it |

A test that cannot be written through the command (for example the report status order) uses reports put in the temporary folder and reads their statuses from the summary.
