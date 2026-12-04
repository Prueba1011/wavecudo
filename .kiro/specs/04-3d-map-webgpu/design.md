# Design: 3D map with the WebGPU engine

Source: BRIEF.md sections 4, 6 ("3D map"), 12, 13. Steering: `model-rules.md`, `ui-design.md`.

## Overview

```
/map3d (client component, ssr:false)
  ├─ loaders ─► terrain, weather, pumps, places, reports, UNOSAT, basins, districts, summary
  ├─ SimulationController
  │     ├─ WebGPU engine (src/gpu/water-gpu.ts, shader water.wgsl)    ← Now and 2023
  │     └─ CPU engine (src/model/water.ts, in a Web Worker)           ← fallback, ?engine=cpu, ?test
  │   → per-day depth arrays → mosquito model (src/model/mosquito.ts) → day series (series.ts)
  ├─ Scene (three.js): terrain mesh, streets texture, water layer, hatch, particles, pins, layers
  └─ UI: header extras, side panel, timeline chart, layers and legend, banners
```

## Files

| File | Role |
|---|---|
| `src/gpu/water.wgsl.ts` | The WGSL source as a string |
| `src/gpu/water-gpu.ts` | Device setup, buffers, per-day dispatch, corrections pass, reduction passes, readback |
| `src/gpu/engine.ts` | `WaterEngineApi` interface: `run(inputs) → DayResults` implemented by GPU and CPU |
| `src/model/sim-season.ts` | Season setup shared by both engines: day list, hourly rain, ET0, pump shares, correction schedule, river mask |
| `src/ui/map3d/` | `Map3DPage`, `SimulationController`, `Scene`, `terrain-mesh.ts`, `streets-texture.ts`, `water-layer.ts`, `mosquito-layer.ts`, `pins.ts`, `overlays.ts`, `radar.ts`, `Timeline`, `SidePanel`, `LayersPanel`, `Legend`, `series.ts`, `cpu-worker.ts` |
| `src/ui/lib/radar-catalog.ts` | STAC query and GeoTIFF read, also used by the team Updates row |

## The engine

**Buffers.** `terrainZ` (f32), `dz` for edge differences (f32, 4 per cell), `riverMask` (u32), `water` (f32), `flowNext` (f32), `rainPerHour` (f32 per hour of the record), `et0PerDay`, `pumpCells` and `pumpShares`, per-day output buffers `endDepth`, `maxDepth`, `outflow` (f32, days × cells), and a small totals buffer.

**Dispatch.** One compute pass per substep group. Per substep: kernel 1 computes flows and updates `flowNext` from the start-of-substep `water`; kernel 2 applies rain, losses, pumps and river (in that order) and writes `water`. Accumulation of mass terms: each workgroup reduces its cells and writes partial sums to a totals buffer indexed by (day, workgroup). Partial sums are added on the CPU after the readback in float64. All 384 substeps of a day are encoded in one command buffer (ping-pong is avoided by using the two-kernel structure above), then the corrections pass runs, then the day's outputs are copied to the output buffers. The whole season is submitted day by day without waiting for the GPU until the end.

**Why the same order matters.** The CPU engine of spec 1 stores `Float32Array` state and computes flows from `dz + (w_i − w_j)`. The shader does the same, with the same clipping. This keeps the two engines within a small difference. Do not use fused operations or reorder additions in only one of them.

**Corrections on the GPU.** The CPU side precomputes, per day, a list of affected cells with `(cell, setDepth, minDepth, mode)` from the reports (the same function as spec 1, extracted into `sim-season.ts`). A small compute pass applies the list in the order the CPU applies it. Mass terms `set` and `removed` accumulate in the same totals buffer. Persistence minimums for future days are folded into the list for those days at setup, so the shader only applies a list.

**CPU engine in a worker.** `cpu-worker.ts` runs `WaterEngine` from `src/model/water.ts` for the whole season and posts the typed arrays back (transferable). The page shows "Computing on the CPU…" with progress per day.

**Results.** Both engines return `DayResults { endDepth[], maxDepth[], outflow[], balance[], runMs, engine }`. The same `series.ts` then derives the daily figures and runs the mosquito model on `endDepth`.

**Two runs in Now mode.** The page runs the season twice per engine: the corrected run (reports and pumps) and the model-alone run (pumps, zero reports). `src/model/measure.ts` and `analysis.ts` (spec 1) then give the hits alone, the hits with earlier reports, the false alarms, the misses and each zone's levels from those results. This is what makes the GPU-versus-CPU agreement testable on levels and hit counts, not only on depths. The extra run costs one more GPU pass of the same size; the CPU worker runs both in sequence.

## Scene

**Terrain mesh.** A `PlaneGeometry` of 135 × 135 vertices, heights from the smoothed terrain (vertical exaggeration constant named in one place, default 3×, chosen to read well; document it in the legend as "exaggerated"). Vertex color from a height ramp, hill shading from vertex normals and a light vector from the northwest, baked into a texture the same size.

**Streets texture.** 2048 × 2048 canvas stitched from Esri tiles at zoom 16 covering the block, drawn with `filter: contrast(1.6) brightness(1.05)`, then used as a map with a `screen`-blend custom shader (`ShaderMaterial`: `1 − (1 − base) × (1 − street)`). Tile failures leave the relief without streets, with a note.

**Water layer.** A second plane with a `DataTexture` (R32F or R8 normalized) of the current day's depth, a fragment shader doing the color ramp and the opacity formula, `AdditiveBlending`, `depthWrite: false`. A day change updates the texture.

**Second wave.** Hatch is a second shader on the ground, driven by a mosquito texture for the day. Particles are one `Points` object with 1,400 points; their positions are drawn from cells with the day's value above 0.3, rise and reset with a time uniform. Reduced motion preference lowers the count and speeds.

**Pins and overlays.** Pins are instanced meshes. UNOSAT polygons, districts and zones use `Line` and `ShapeGeometry` draped on the terrain by sampling height. Diamonds for basins and press places are sprites.

**Controls.** `OrbitControls` (from the three.js examples, version-matched) with damping, pan on right-click and two fingers, the "Starting view" button, the help line hidden at 820 px or less.

## Timeline and chart

`series.ts` returns arrays by day for the visible window: rain mm, standing water hectares, city mosquito value (normalized 7-day risk as the city total), and cases (the validation file's weekly series spread to the week's days, department in Now, Piura district in 2023). The chart is SVG on paper with the atlas inks (blue, fuchsia, amber dashed), its own scale per series, a vertical line for the selected day and a dotted line for today. The play loop uses `requestAnimationFrame`, 5 days per second, a 2.6 s pause at the banner day.

## Radar

`radar-catalog.ts` posts a STAC search for collection `GFM` with the block's bounding box and recent datetime range, lists the passes (date, orbit), and reads the flood extent asset with `geotiff.js` windowed to the block. The result becomes a texture on the radar layer, and the hectares of flood extent feed the side panel and the team page row. The catalog request and the asset must be inspected live once at the start of the task (open question 2). Reads run lazily when the layer is turned on and when the panel opens.

## New reports

A 15 s poll of `GET /api/reports` compares the count and the latest id. A `BroadcastChannel("wavecudo")` announces report sends between tabs (the report page posts the message after a successful send, a one-line change in spec 2's code). On a change, the controller re-runs the season, replaces the day results and flashes the list.

## `?test`

Runs the GPU engine and the CPU engine (worker) on the same inputs (both runs of Now mode), then shows, each line marked "agrees" or "differs":

| Line | Agrees when |
|---|---|
| Largest end-of-day depth difference, with its day and cell | 2 mm or less |
| Zones whose level differs (current week and the next 2) | zero, with the list when not |
| Hits alone and hits with earlier reports, for each engine | equal counts |
| Worst balance error of each engine | both below 0.1 % |
| Run times | informational |

The 2 mm limit and the two equality conditions are fixed by the user. They are not parameters. The Playwright scenario reads these lines from the page.

## Decisions to confirm in review

- Vertical exaggeration default (3×).
- `OrbitControls` for the camera (the brief describes its behavior, not the library).
- CPU engine in a worker.
- Dengue by district fill alpha scaled linearly from `0.04` to `0.18` by rate per 100,000 across the three districts (the brief gives only the range).

## Testing strategy

Playwright with `phone` and `desktop` projects, plus a `webgpu` project that launches Chromium with the flags for WebGPU and is skipped without an adapter. Tiles and the STAC catalog are stubbed with `page.route`. The CPU scenarios run in the standard projects. A numbers check compares the browser's today values with the summary through the side panel text.

## Correctness properties

Each property holds for every input the generators produce. The GPU ones run in the browser with WebGPU through the page's `?test` mode and are skipped, with a message, when there is no GPU adapter; each case simulates a whole season, so they use few cases (3). The test names start with the property number.

**Property 1: the GPU engine gives the CPU result.** For any set of reports drawn from the seed reports (any subset, any order), both engines on the same season give a largest end-of-day depth difference of 2 mm or less, the same level for every zone, and the same hit counts.
_Validates: Requirements 3.3, 3.6_

**Property 2: the GPU keeps the mass balance.** For any such set of reports, the worst daily balance error of the GPU engine stays below 0.1 % and every depth stays at 0 or above.
_Validates: Requirements 3.5_

**Property 3: the browser chain matches the server.** In Now mode, for any engine, today's hectares with water and zones with many mosquitoes match the summary within 1 %, and the hit counts match within the tolerance of spec 1.
_Validates: Requirements 4.3, 4.4_

**Property 4: water is drawn only where there is water.** For any simulated day, the water layer has zero opacity on river cells and on cells under 2 cm, and elsewhere its opacity is `min(0.62, 0.22 + depth_m/0.6) × 0.9`, times 0.55 during the second wave.
_Validates: Requirements 5.3_

**Property 5: the side panel follows the slider.** For any day in the timeline, the hectares with water, the days of the longest puddle and the zones with many mosquitoes in the side panel equal the simulation's values for that day, and `?day=` with that date opens the same day.
_Validates: Requirements 7.5, 8.1_
