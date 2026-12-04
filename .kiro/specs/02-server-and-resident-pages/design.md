# Design: server and resident pages

Source: BRIEF.md sections 5 to 7, 11 to 13. Steering: `ui-design.md`, `guardrails.md`, `tech.md`, `testing.md`.

## Overview

```
Browser ── pages (server-rendered frame + client components) ─┐
        ── fetch /data/..., /api/status, /api/reports ────────┤
                                                              ▼
Next.js server  ── route handlers (src/app/api, src/app/data)
                ── instrumentation.ts ─► scheduler (every 15 s)
                                          └─► worker thread ─► run.ts (spec 1) ─► summary-b0_0.json (atomic)
DATA_DIR: summary-*.json, reports.jsonl, photos/, weather-now.json, lock, scheduler state
```

## Routes

| Route | Handler |
|---|---|
| `/` | Home page |
| `/how-it-works` | How it works |
| `/zone` (`?z=E7`) | My zone |
| `/report` (`?z=E7`) | Report |
| `/team`, `/map3d`, `/agents` | placeholders (replaced by specs 3, 4, 5) |
| `/brigade` | not yet (spec 3) |
| `GET/POST /api/reports` | list, create |
| `GET /api/status` | calculation state |
| `POST /api/recalculate` | team only |
| `GET /data/summary/[area]`, `GET /data/photos/[name]`, `GET /data/files/[name]` (the data files of `assets/data/` that pages read), `GET /data/weather` (the last weather response) | allow-listed files |

URLs of pages: the brief names them `zone`, `report`, `team`, `brigade`, `map3d`, `agents`. `how-it-works` is our name for How it works.

## Server modules (`src/server/`)

| Module | Role |
|---|---|
| `http.ts` | `json()`, `error()` helpers that add `Cache-Control: no-cache`; client address from `x-forwarded-for` or the socket |
| `rate-limit.ts` | In-memory sliding window per address and bucket (40 reports per 10 min). Reset on restart, which is acceptable |
| `team-auth.ts` | Team key header check (constant time), server-machine check (loopback address), 401/403 |
| `brigade-code.ts` | Creates `.brigade` (8 hex characters, `crypto.randomBytes`) on first start, reads it |
| `reports-validate.ts` | Pure validation and normalization of a POST body into a stored report. Returns `{ok, report}` or `{error, status}` |
| `reports-store.ts` | (from spec 1) append, read all, photo write |
| `scheduler.ts` | Interval loop, run conditions, state file `scheduler.json` (`lastReportAt`, `lastRun`, `lastFailure`) |
| `calc-worker.ts` | Worker thread entry: runs the calculation and posts progress and result |
| `calc-runner.ts` | Starts the worker, lock file, 900 s timeout, atomic swap, status |
| `public-files.ts` | Allow-list and file reading for `/data/...` |

`src/instrumentation.ts` calls `startScheduler()` once, only when `process.env.NEXT_RUNTIME === "nodejs"`.

## Scheduler

Run conditions, evaluated at each check: no summary; no `generatedAt`; summary's Lima date earlier than today; `now − generatedAt > 6 h`; `lastReportAt` set and `now − lastReportAt ≥ 2 min` and later than the last run's start. After a failed run, `lastFailure` is recorded and the same conditions are re-evaluated at the next check. A report-triggered run that failed waits for another report, because the report condition needs `lastReportAt > lastRunStart` (a failed run still sets `lastRunStart`).

The lock file holds the process id and start time. A lock older than 900 s, or whose process is gone, is stale and removed.

The worker thread loads `src/model/run.ts` through a compiled entry. Next.js bundling of worker threads is fragile, so `calc-worker` is built as a plain JS file by a small build step (esbuild) into `dist/` and located by path at run time. In development, run it through `tsx`. The task list covers this. The same entry serves `npm run calc` in spec 1's CLI, so one code path runs everywhere.

## Pages and components

Pages are server components that render the frame (`Header`, language provider, status line host). Data-heavy parts are client components loaded with `next/dynamic(..., { ssr: false })`.

| Area | Components in `src/ui/` |
|---|---|
| Frame | `Header`, `ReportBar`, `LanguageButton`, `Loading`, `StatusLine`, `Footer` |
| i18n | `i18n/dictionary.ts` (`es` and `en` objects with identical keys, typed so a missing key fails the build), `i18n/provider.tsx`, `useT()` |
| Data | `useSummary()` fetches `/data/summary/b0_0` with timeout, retry and the 8 s loading note |
| Alert | `PosterBand` (level, date, sentence), `TwoWavesChart` (SVG), `MiniTwoWaves` |
| Maps | `maps/BaseMap` (Leaflet setup, gray tiles, wheel-after-click, buttons), `maps/CellLayer` (bilinear canvas overlay), `maps/ZoneLayer`, `maps/ZoneMap`, `maps/HomeMap`, `maps/ReportMap`, `maps/markers.ts` |
| Home | `AddressSearch`, `UseLocation`, `ZoneCard`, `WeekPlayer`, `HomeSteps`, `RoleCards` |
| My zone | `ZoneAlert`, `WhatToDo`, `ReportsCard`, `WeekBars`, `PlacesList`, `ZoneReports`, `HowSure`, `DengueDistrict`, `ShareButtons` |
| Report | `ReportFlow` (state machine), `PhotoStep`, `DepthStep`, `ContainersStep`, `MapStep`, `WhenStep`, `NewsFold`, `DoneScreen`, `report-queue.ts` (localStorage queue), `image-reduce.ts` |
| Logic | `lib/level.ts`, `lib/format.ts`, `lib/zone-id.ts` (zone containing a point), `lib/layers.ts` (decode a layer string), all pure and under `src/ui/lib/` |

**Summary decoding.** Layer strings are decoded in the browser once (`layers.ts`). Zone data is indexed by id.

**Cell layers.** `CellLayer` draws one canvas image per layer and week (cached in a Map keyed by layer and week id). Each canvas pixel is computed by bilinear interpolation between cell centers (6 px per cell, so 810 × 810 px), thresholded into the 4 water classes or 3 mosquito classes, and colored with the class fill. The lowest class fades in over its edge. River cells are masked clear. The image is placed as a Leaflet `ImageOverlay` with CSS `mix-blend-mode: multiply`.

**Home map play.** State `weekIndex` over visible weeks plus a final "alert" step. A timer advances one step per 1.1 s and stops at the alert step. Zone labels follow the brief's rule.

**Report flow.** A state machine: `choose → (photo) → (depth | containers) → map → when → send → done`. The flow reads the summary only for the zone of a tapped or GPS point and for the done screen. The queue lives in `localStorage` under one key. The retry runs on load, on the `online` event and after each send. Photos are reduced with a canvas: longest side 800 px, `toBlob("image/jpeg", 0.7)`, then base64. The container photo is drawn with tap marks before reduction.

**Hand switch.** The flag is stored in `localStorage`. The three big buttons use `flex-direction` and `align-self` on the chosen side.

**Zone lookup of a point.** Pure function: from lat/lon to cell, to zone, using the summary's `area` bounds and the zone cell sizes.

## Data flow of a report

1. The browser POSTs to `/api/reports`.
2. `reports-validate.ts` returns a report or an error. The route stores it, writes the photo, calls the scheduler's `noteReport()` (sets `lastReportAt`).
3. 2 minutes after the last report, the scheduler starts a run. The new summary appears, and the status line says "a new calculation is ready · refresh".
4. My zone shows the report in the list with the status computed by the model from the summary on the next calculation. Between sending and the next calculation, the page shows its own report from the phone as "not verified" (the status of a fresh, unconfirmed report). The brief's "not verified" scenario relies on this. Open point: the page must say the report is waiting for the next calculation.

## Security notes

- Notes and the source URL are sanitized at the server and escaped when rendered (React escapes; no `dangerouslySetInnerHTML`).
- Photo bytes are checked (`FF D8 FF`), size is capped by the 600,000-byte body limit, and file names are random hex. The photo route accepts `^[0-9a-f]{12}\.jpg$` only.
- Rate limiter keys are the client address. Behind a proxy, `x-forwarded-for` is trusted only when `TRUST_PROXY=true` (a new variable, added to `.env.example`, default false). Open question below.
- Team key header name: `x-team-key`. The key is never logged.
- The brigade code is compared in constant time and never returned except to the team in spec 3.

## Testing strategy

- **HTTP tests** (`tests/http/*.test.ts`): start the server once with a temporary `DATA_DIR` and a summary produced by `npm run calc` on the pinned day (or a small fixed summary file written by the harness). Cover the validation matrix, rate limit (41st report in 10 minutes gets 429), team-only calls with and without the key, `/data/...` allow-list (404 for `.env.local`, `reports.jsonl`, `.brigade`, `candidates`, traversal `..%2f`, also HEAD), `Cache-Control`, scheduler behavior with a faked clock through `WAVECUDO_TODAY` and short waits (the 2-minute wait is tested by reading `/api/status` pending state, not by waiting 2 minutes).
- **Playwright** (`e2e/*.spec.ts`, projects `phone` 375 × 812 and `desktop` 1366 × 900): scenarios in requirement 12. Camera mocked with a fake media stream, GPS with `context.setGeolocation`, Nominatim and tiles with `page.route`.
- An i18n sweep visits each page in both languages and fails on a key shown as text, on an element whose text is in the other language's dictionary, and on any console error.

## Open question on proxies

A VPS behind a reverse proxy needs the real client address for rate limits. Default: `TRUST_PROXY=true` makes the server read the first `x-forwarded-for` value. Otherwise the socket address is used. Tell the user and add the variable to `.env.example`.
