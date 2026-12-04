# Spec 6: news search and city blocks

Work order step 6 (BRIEF.md section 15): news search; city blocks.

Source of truth: BRIEF.md section 9 (News search), section 8 (City blocks), section 11 (`/api/news`, `/api/areas`), section 6 (News on the Health team page, area line on Home, block name in the 3D header), section 7 (map outlines of other blocks), section 14 (News tests, block request scenario). Specs 1 to 5 must be done.

Done means: the server finds flood news with Firecrawl (stubbed in tests), locates candidates, and the team approves or hides them, so approved ones reach the model as reports; and anyone can request another block of the city, which is cropped at once, shown in 3D, and modeled by the server.

## Scope decisions

- Real Firecrawl credits are limited. Development and tests use a stub. One live search tests the feature once, after the user says yes (`guardrails.md`).
- Block summaries for blocks other than `b0_0` use the same format. Their measurement and 2023 replay fields come from the data that falls inside that block (the replay and the validation files cover the main block only, and the summary says so).
- The `NOMINATIM_URL` variable of spec 5 is reused. A new test-only variable `FIRECRAWL_API_URL` (default `https://api.firecrawl.dev`) points the server to the stub (open question 1).

# Part A: news search

## Requirement 1: search

**User story:** As the health team, I want the server to find news about flooding in Piura every day, so reports from the press reach us without reading every site.

1. WHEN the key `FIRECRAWL_API_KEY` is set THE SYSTEM SHALL search once per Lima day at the first check at or after 7:00 (the loop checks every 60 s, so a server started later searches then), and on demand from the team page.
2. IF the key is missing THEN THE SYSTEM SHALL keep the news search off, answer 400 to an on-demand search with a plain message, and show "search off: no key" on the team page.
3. THE SYSTEM SHALL call `POST {FIRECRAWL_API_URL}/v2/search` with source `news`, `country: PE`, `location: Piura,Piura,Peru`, `tbs: qdr:d` (last day; `qdr:w` for a week on demand), three Spanish queries about flooding in Piura, `limit: 10` each, keeping the `news` and `web` results.
4. THE SYSTEM SHALL treat an article as new when its URL is missing from the stored list of seen URLs (at most 2,000 kept).
5. THE SYSTEM SHALL keep only new articles whose title or summary names Piura, Castilla or Veintiséis de Octubre and water (inundación, aniego, agua empozada, lluvia…).
6. THE SYSTEM SHALL read at most 4 new articles per run with `POST {FIRECRAWL_API_URL}/v2/scrape`, formats `markdown` and `json` (a schema and a prompt), `onlyMainContent: true`.
7. THE SYSTEM SHALL ask the extraction for each place with water or already dry: the place, district, depth when the article gives it, date and a short literal quote. The prompt SHALL exclude places in other towns and vague places. THE SYSTEM SHALL drop places whose district is "otro".
8. WHEN a read fails THE SYSTEM SHALL still mark the article as seen.
9. THE SYSTEM SHALL read the candidate list again and merge at the end of each search, so approvals made meanwhile are kept.
10. WHEN a search is already running and another is asked THE SYSTEM SHALL answer 202 and let the running search continue.

## Requirement 2: credits

1. THE SYSTEM SHALL count credits after each call: Firecrawl's `creditsUsed` when given; otherwise 2 per 10 search results and 5 per JSON read.
2. THE SYSTEM SHALL stop a run when the month's total has reached `FIRECRAWL_MONTHLY_CAP` (default 900), checked at the start of a run and before each read, and stop reading when 5 more credits would pass the cap. The three searches can pass the cap by a few credits.
3. THE SYSTEM SHALL keep the credits per month in a file in the data folder and show used, cap and remaining on the team page.
4. THE SYSTEM SHALL keep the key on the server, read from the environment, and never return it or write it to a log.

## Requirement 3: locating

1. THE SYSTEM SHALL locate each place with Nominatim bounded to the block, with "Av.", "Jr.", "Ca.", "Urb." and "AA.HH." written in full, at most one request per second.
2. WHEN the place is a crossing THE SYSTEM SHALL try the crossing first, then the first street.
3. THE SYSTEM SHALL reject a result in another district. Otherwise the candidate stays "not located" for the team to place by hand.

## Requirement 4: warning marks

1. THE SYSTEM SHALL give each candidate the marks of BRIEF.md section 9 in both languages: outside the area (exists in Piura, with distance and direction), other city (the name exists only outside Piura), other district (Tambogrande, Sullana, Catacaos…), vague ("centro de Piura"), not in the text, quote not literal (fewer than 60 % of its consecutive word pairs, at least 3 pairs, are in the text), from a video (the phrase is a video title on the page), not on the map (not on OpenStreetMap under that name: place it by hand), already in the reports (same source and within 300 m, or same place).
2. THE SYSTEM SHALL check "outside the area", "other city" and "not on the map" only for candidates that stayed unlocated and are not marked "other district" or "vague".
3. THE SYSTEM SHALL treat marks as information. The team decides.

## Requirement 5: review

1. THE SYSTEM SHALL keep candidates waiting for the team's review and never send them to the model before.
2. WHEN the team approves a candidate THE SYSTEM SHALL turn it into a report (origin `noticia`, the article link, the quote as the note, the stated depth or 30 cm marked `approx_depth` when the article omits it), and ask for a recalculation with the usual 2-minute wait.
3. WHEN the team approves a candidate with `lat` and `lon` THE SYSTEM SHALL use that point, if it is inside the block.
4. WHEN an approved candidate is approved again THE SYSTEM SHALL refuse with a plain message.
5. WHEN the team hides a candidate THE SYSTEM SHALL keep it hidden.
6. WHEN the team undoes an approved or hidden candidate THE SYSTEM SHALL return it to pending, remove its report if there is one, and ask for a recalculation.
7. THE SYSTEM SHALL answer `POST /api/news/search` and `POST /api/news/review` only for the team.

## Requirement 6: news routes

1. `GET /api/news` SHALL return the candidates, marks, credits and the last search, for the team.
2. `POST /api/news/search` SHALL take `{period: "qdr:d" | "qdr:w"}` and start a search (400 when the key is missing, 202 when one is running).
3. `POST /api/news/review` SHALL take the candidate id and `approve` (with optional `lat, lon`), `hide` or `undo`.
4. THE SYSTEM SHALL keep the raw candidate files out of public files (404).

## Requirement 7: news on the team page

1. THE SYSTEM SHALL fill the News section of "What the server found" (spec 3) with the findings. Each candidate shows its place, quote, link and warning marks. Marked candidates are listed after unmarked ones.
2. THE SYSTEM SHALL offer per candidate: Approve (only when located), "Place" (for unlocated ones) or "Move" (located ones) that opens a map where a tap inside the block approves it at that point, Hide, and Undo (back to pending, for approved or hidden ones).
3. THE SYSTEM SHALL offer "hide all marked", "Search now (last day)" and "Search the last week", each with a confirmation that says "up to ~N of the M credits left", with N computed from the search and read limits (26 with the brief's limits) and M from the credits file.
4. THE SYSTEM SHALL show the tab's count of candidates waiting for review.
5. THE SYSTEM SHALL show the marks and texts in the chosen language.
6. THE SYSTEM SHALL render quotes and place names as text only.

# Part B: city blocks

## Requirement 8: block geometry and registry

1. THE SYSTEM SHALL name blocks by their offset from the main block in blocks east and south: `b0_0` is the main block, `b1_0` the one to its east, `b0_-1` the one to its north. Blocks are 135 × 135 cells and align with the main block so they tile edge to edge.
2. THE SYSTEM SHALL keep a registry in the data folder with, for each block, its id, name, status (`requested`, `modeled`, `failed`), whether its terrain is ready, bounds, request time and last model time.
3. THE SYSTEM SHALL treat `b0_0` as modeled from the start, with the name "Centro de Piura" or a name from the files (open question 2).

## Requirement 9: requesting a block

1. WHEN `POST /api/areas` is called with `lat` and `lon` THE SYSTEM SHALL answer 201 with the block containing that point, or with the existing block.
2. IF the point is outside the terrain mosaic THEN THE SYSTEM SHALL refuse with a plain message.
3. THE SYSTEM SHALL keep at most 20 requests waiting at once, and accept 5 requests per address every 10 minutes (429 beyond).
4. WHEN a block is requested THE SYSTEM SHALL store it with status `requested`, crop its terrain at once (under a second) in the format of `relieve-fabdem.json` with the cell size from the latitude, and in the background name it from its center with Nominatim reverse geocoding (zoom 14): city or district and neighborhood, for example "Veintiséis de Octubre · Ciudad de Dios"; offline it stays "Block <id>".
5. WHEN `GET /api/areas` is called THE SYSTEM SHALL return the blocks, their status and whether their terrain is ready.

## Requirement 10: modeling blocks

1. WHEN `MODEL_REQUESTED_AREAS=true` THE SYSTEM SHALL model requested blocks on its own, after the main block, and refresh modeled blocks once a day.
2. THE SYSTEM SHALL provide `npm run calc -- --area <id>` to model one block by hand.
3. THE SYSTEM SHALL run each block's calculation like the main block's (spec 1) with the block's terrain and the places, pumps, reports and basins inside it, and write `summary-<id>.json`.
4. THE SYSTEM SHALL set a block's status to `modeled` when its summary is written and `failed` when the calculation fails, with the previous summary kept.
5. THE SYSTEM SHALL state in each non-main summary that the 2023 replay and the validation files cover the main block only.
6. THE SYSTEM SHALL keep each block's calculation on its own (water leaving a block is lost to its neighbor).

## Requirement 11: blocks on the pages

1. THE SYSTEM SHALL take the block from `?area=b1_0`, remember it on the device, and fall back to the main block while the chosen block has no summary.
2. THE SYSTEM SHALL show the area line above the Home map with the current block's name, or a selector when two or more blocks are modeled. Home lists only modeled blocks.
3. THE SYSTEM SHALL provide the "Another part of the city" button above the Home map: it zooms out and explains what to do. Tapping outside the modeled area SHALL mark that block and offer "Ask for this area".
4. THE SYSTEM SHALL show other blocks on the maps with a dashed outline and their status ("modeled · tap it", "requested", "failed").
5. THE SYSTEM SHALL show the block's name in the 3D header, with a selector when several blocks have their terrain ready and "+ see another part", which leads to the home map to ask for one. THE SYSTEM SHALL let the 3D page show any block whose terrain is ready, before the server models it, running the water in the browser.
6. THE SYSTEM SHALL key remembered zones by block.
7. THE SYSTEM SHALL list the known limits in "How it works": each block is calculated on its own, the 2023 replay was measured on the main block (already there from spec 2; check it says so).
8. THE SYSTEM SHALL let the MCP tools take `area` for any modeled block (spec 5).

## Requirement 12: terrain mosaic use

1. THE SYSTEM SHALL read the mosaic from `assets/dem/`, else the data folder, else download it into the data folder (spec 1), and crop blocks from it at pixel x = 1246 + 135 × east, y = 605 + 135 × south.
2. THE SYSTEM SHALL compute block bounds from the pixel position: north = −5 − y / 3600, west = −81 + x / 3600, with 135 pixels per side.

## Requirement 13: tests for this step

1. THE SYSTEM SHALL have news tests with Firecrawl and Nominatim stubbed: a search creates candidates with the right marks; seen URLs are not read again; the cap stops a run; credits are counted; approve and undo work; a repeated approval is refused; approve at a given point works and outside the block is refused; routes are team only; the raw candidate files answer 404.
2. THE SYSTEM SHALL have a block test: requesting a block outside the area stores it as `requested`, crops its terrain, refuses a point outside the mosaic, enforces the 20-waiting and 5-per-address limits, and, with `npm run calc -- --area`, writes its summary.
3. THE SYSTEM SHALL have Playwright scenarios: the news tab with candidates (approve, place, hide, undo, hide all marked, confirmation texts); requesting a block from the Home map shows it dashed with status; the area selector appears with two modeled blocks; the 3D page opens a block whose terrain is ready; both languages; no console errors.
4. THE SYSTEM SHALL run one live search once, only after the user agrees, with `FIRECRAWL_LIVE_TEST=1` in the command (open question 3).

## Open questions

1. **Stub variables.** Default: `FIRECRAWL_API_URL` and `NOMINATIM_URL` (spec 5) as test-only overrides, listed in `.env.example`.
2. **Name of the main block.** The brief gives block names only for requested ones. Default: name `b0_0` "Centro de Piura" in Spanish and English.
3. **The live test.** Default: after the stubbed tests pass, ask the user for permission and run one search with `qdr:d`, printing counts and credits used, never the key or full articles.
4. **"From a video" detection.** The brief gives the rule in one phrase. Default: a quote counts as a video title when the page text shows it as a heading or link text within a line that contains a video marker (for example "Video", "Ver video", or a YouTube link). Review with real pages.
