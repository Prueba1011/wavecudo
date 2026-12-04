# Design: news search and city blocks

Source: BRIEF.md sections 8, 9, 11. Steering: `guardrails.md` (credits, secrets), `honest-numbers.md`.

## Overview

```
scheduler (every 60 s news check, every 15 s calc check)
   ├─ news: search ─► filter ─► read (≤ 4) ─► locate ─► marks ─► news-candidates.json
   │            Firecrawl v2 (FIRECRAWL_API_URL)   Nominatim (NOMINATIM_URL)
   └─ blocks: requested → model (worker) → summary-<id>.json

Team page ── /api/news, /api/news/search, /api/news/review ── approve ─► reports.jsonl (origin noticia) ─► recalculation
Home / 3D ── /api/areas (GET list, POST request) ── terrain-<id>.json (cropped at once) ── summary-<id>.json
```

## News modules (`src/server/news/`)

| File | Role |
|---|---|
| `firecrawl.ts` | `search(query, period)` and `scrape(url)` over `fetch` with a timeout, base URL from `FIRECRAWL_API_URL`, key from `FIRECRAWL_API_KEY`; returns results and `creditsUsed` |
| `credits.ts` | Month key in Lima time, `credits.json` `{month, used, calls}`, `canSpend(n)`, `add(n)` |
| `filter.ts` | Name test (Piura, Castilla, Veintiséis de Octubre) and water words, accent-insensitive |
| `extract.ts` | The JSON schema and the Spanish prompt for the scrape; drops district "otro" |
| `locate.ts` | Expands abbreviations, tries crossing then first street through Nominatim bounded to the block, rejects another district; one request per second |
| `marks.ts` | The nine marks as pure functions of `(candidate, pageText, reports, geocoder)` |
| `candidates.ts` | Store `news-candidates.json`, `news-seen.json` (≤ 2,000 URLs), merge at the end of a search, statuses `pending`, `approved`, `hidden` |
| `review.ts` | approve, hide, undo, with the report creation and removal |
| `run.ts` | One search run: credits checks, the three queries, filter, reads, locate, marks, merge; single-flight guard |
| `scheduler-news.ts` | The 60 s loop, "first check at or after 7:00 Lima", last search date |

**Calls and credits.** Search: three queries, `limit: 10`, estimated at 2 credits per 10 results when `creditsUsed` is missing. Scrape: formats `markdown` and `json`, estimated at 5. Before each read, `credits.canSpend(5)` must hold, with the cap at `FIRECRAWL_MONTHLY_CAP`. The "up to ~26 of the N credits left" text uses `3 × 2 + 4 × 5` computed from named constants in one file, shared by the server and the page.

**Queries.** Three Spanish queries about flooding in Piura (for example inundación en Piura calles, aniego Castilla Veintiséis de Octubre, lluvia Piura agua empozada). They are constants in `queries.ts`. Review with the user.

**The extraction prompt.** Spanish. Asks for places with water or already dry on streets of Piura, Castilla or Veintiséis de Octubre, each with place, district (one of the three or "otro"), depth in cm if the article states it, the date, and a short literal quote from the text. Excludes other towns and vague places such as "centro de Piura" (those are marked, not extracted, when they slip through).

**Marks (pure functions).**

| Mark | Test |
|---|---|
| other district | district text names Tambogrande, Sullana, Catacaos or another district outside the three |
| vague | place matches a short list of vague forms ("centro de Piura", "la ciudad", "zona baja") |
| not in the text | the place name, accent-insensitive, is not in the page text |
| quote not literal | consecutive word pairs of the quote in the page text, less than 60 %, at least 3 pairs |
| from a video | the quote appears in a line with a video marker, as in open question 4 |
| outside the area, other city, not on the map | for unlocated candidates not marked "other district" or "vague": a Nominatim search without the bounded box; found in Piura outside the block gives "outside the area" with distance and compass direction from the block center; found only outside Piura gives "other city"; not found gives "not on the map" |
| already in the reports | same source URL and within 300 m of a report, or the same place text |

Each mark has a code, and `es` and `en` texts built from its values (distance, direction, city).

**Review.** Approve creates a report through the same function as `POST /api/reports` (shared validation, origin `noticia`), stores the report id in the candidate, and calls `noteReport()` so the 2-minute wait applies. Undo deletes that report from the reports file (rewrite atomically) and calls `noteReport()` again. Approve of an already approved candidate returns 409 with a Spanish message. Approving a candidate with a point that is outside the block returns 400.

**Routes.** `src/app/api/news/route.ts`, `search/route.ts`, `review/route.ts`, all team only. `search` starts the run without waiting for it and answers 202 with the state, unless the key is missing (400).

## Block modules (`src/server/areas/`)

| File | Role |
|---|---|
| `geometry.ts` | Block id ↔ offsets, pixel position, bounds, point → block id |
| `terrain-crop.ts` | Reads the mosaic with `geotiff.js`, crops 135 × 135 floats, writes `terrain-<id>.json` in the format of `relieve-fabdem.json` with cell sizes from the latitude (`30.8` m east-west × `30.71` m north-south at this latitude, from `111320 × cos(lat) / 3600` and `110574 / 3600`; confirm they match the main block's values to within rounding) |
| `registry.ts` | `areas.json`: read, update atomically, limits (20 waiting, 5 per address in 10 minutes) |
| `naming.ts` | Nominatim reverse at zoom 14, builds "<district> · <neighborhood>", fallback "Block <id>" |
| `model-queue.ts` | Picks the next requested block, runs the calculation in the worker, updates status; daily refresh of modeled blocks |
| `routes` | `GET/POST /api/areas` |

**Per-block calculation.** `runBlock` (spec 1) already takes a block id. Inputs for a block: its terrain file, the same weather, the pumps, places, reports and basins filtered by the block bounds. The summary's `area` field holds the block id, name, bounds and a `coversMainBlockOnly` flag set on the 2023 replay and the validation parts. A block with no judged reports gets `hits: null` and the pages show "not measured here".

**Scheduler.** The existing 15 s check gets a second step: when the main block is fresh and `MODEL_REQUESTED_AREAS=true`, take the next requested block. One calculation at a time stays true across all blocks (same lock file).

**Pages.**

- `useArea()` reads `?area`, then `localStorage` `wavecudo.area`, then `b0_0`. It asks `/api/areas` for the list, chooses the block with a summary, and falls back to the main block.
- `AreaLine` on Home shows the name or the selector. `AnotherPartButton` and `BlockRequestCard` on the Home map.
- `BlockOutlines` draws the other blocks dashed with their status text and handles taps. A tap outside every known block computes the block id from the point and shows "Ask for this area" (`POST /api/areas`).
- The remembered zones key: `wavecudo.zone.<area>`.
- 3D page: terrain URL becomes `/data/terrain/<area>`. When there is no summary for the block, the page runs without the comparison panel and says "not modeled yet by the server".

**Public files.** The allow-list gains `areas.json` (without request addresses: the registry keeps addresses only in memory for rate limiting, not in the file), `terrain-<id>.json` and `summary-<id>.json`. News candidate files and `credits.json` stay private.

## Security notes

- The Firecrawl key is read from `process.env` inside `firecrawl.ts` only. It is never logged. Errors log the status and URL, not headers.
- Page text and quotes are untrusted. They are rendered as plain text. Candidate URLs are shown as links only when they start with `http://` or `https://`.
- Rate limits for `POST /api/areas` keep the Nominatim naming under its policy. All Nominatim calls pass through one queue with at least 1 second between calls and a generic User-Agent.
- Reverse geocode results are used only as text, escaped on render.

## Testing strategy

- A test harness starts two small HTTP servers (Firecrawl stub, Nominatim stub) with scripted answers and points the app to them with `FIRECRAWL_API_URL` and `NOMINATIM_URL`. The stub Firecrawl records every call so tests can assert credits, call counts and the 4-reads limit.
- News fixtures: one article per mark (outside the area, other city, other district, vague, not in the text, quote not literal, from a video, not on the map, already in the reports) plus one clean article.
- Block tests use the real mosaic when `assets/dem/` has it (it is 19.6 MB and gitignored, so tests skip block cropping with a message when it is missing, and the README says to download it). Use the stored mosaic to check bounds of `b1_0` against the formula and that the crop of `b0_0` equals `relieve-fabdem.json` within rounding. This also validates the cell size choice.
- The live test is a manual step after the user agrees, outside `npm test`.

## Correctness properties

Each property holds for every input the generators produce. Each one is tested with fast-check against the public interfaces (the routes, the calculation command, the search run with the Firecrawl and Nominatim stubs). Pure rules (geometry, marks, abbreviations) are reached through the routes or the search run. The test names start with the property number.

**Property 1: blocks tile the city.** For any block offsets (east, south) inside the mosaic, the bounds follow the pixel formula, every point inside the bounds belongs to that block id, and neighboring blocks share their edges with no gap and no overlap.
_Validates: Requirements 8.1, 12.1, 12.2_

**Property 2: requesting a block is idempotent.** For any point inside an already registered block, `POST /api/areas` answers that block and the registry keeps the same number of blocks.
_Validates: Requirements 9.1_

**Property 3: the mosaic bounds the requests.** For any point outside the terrain mosaic the request is refused with a plain message, and for any point inside it the request is accepted while the limits allow it.
_Validates: Requirements 9.2_

**Property 4: request limits hold.** For any sequence of requests from any set of addresses, at most 5 are accepted per address in 10 minutes and at most 20 blocks wait at once.
_Validates: Requirements 9.3_

**Property 5: an article is read once.** For any sequence of stubbed search answers across runs, each article URL is read at most once, a failed read still counts as seen, and the seen list keeps at most 2,000 URLs.
_Validates: Requirements 1.4, 1.8_

**Property 6: a run respects its limits and counts its credits.** For any stubbed search answers and any monthly cap, a run reads at most 4 articles, starts no read when 5 more credits would pass the cap, and adds to the month exactly the sum of each call's `creditsUsed`, or its estimate when that field is missing.
_Validates: Requirements 1.6, 2.1, 2.2_

**Property 7: the article filter.** For any title and summary, an article is kept exactly when they name Piura, Castilla or Veintiséis de Octubre and a water word from the list.
_Validates: Requirements 1.5_

**Property 8: the quote rule.** For any quote and article text, "quote not literal" is given exactly when the quote has at least 3 consecutive word pairs and fewer than 60 % of them are in the text.
_Validates: Requirements 4.1_

**Property 9: location marks go to unlocated candidates only.** For any candidate, "outside the area", "other city" and "not on the map" appear only when it stayed unlocated and carries neither "other district" nor "vague".
_Validates: Requirements 4.2_

**Property 10: abbreviations expand once.** For any place name, writing "Av.", "Jr.", "Ca.", "Urb." and "AA.HH." in full gives the same result when applied again.
_Validates: Requirements 3.1_

**Property 11: review keeps one report per approved candidate.** For any sequence of approve, hide and undo actions on a candidate, the reports file holds exactly one report from it while it is approved and none otherwise; a second approval in a row is refused; undo always returns it to pending.
_Validates: Requirements 5.2, 5.4 to 5.6_

**Property 12: decisions survive the merge.** For any decision the team makes while a search runs, the candidate keeps that decision after the search merges its results.
_Validates: Requirements 1.9_

**Property 13: marked candidates come last.** For any set of candidates, the news list shows every unmarked candidate before every marked one.
_Validates: Requirements 7.1_
