# Tasks: news search and city blocks

Specs 1 to 5 are done. Commit after each numbered task. Never call Firecrawl live without the user's OK (`guardrails.md`); tasks 1 to 8 use the stub only.

- [x] 1. Block geometry and terrain crop
  - `areas/geometry.ts`, `areas/terrain-crop.ts` with geotiff.js. Compare the `b0_0` crop with `relieve-fabdem.json` (heights and cell size).
  - Check: the crop of `b0_0` equals the file within rounding. If the cell size formula differs, report `expected vs found` to the user and stop.
  - _Requirements: 12.1, 12.2, 8.1_

- [x] 2. Registry, requests, naming and `/api/areas`
  - `registry.ts`, `naming.ts`, `GET/POST /api/areas`, limits, public files for `areas.json` and `terrain-<id>.json`. Add `FIRECRAWL_API_URL` to `.env.example`.
  - Check: a request outside the mosaic is refused; the 21st waiting request and the 6th request from one address in 10 minutes are refused; the naming falls back to "Block <id>" offline.
  - _Requirements: 8.2, 8.3, 9.1 to 9.5_

- [x] 3. Modeling blocks
  - Make `runBlock` and `npm run calc -- --area <id>` work for any block, filter inputs by bounds, set the `coversMainBlockOnly` flag, update statuses, `model-queue.ts`, scheduler step, `MODEL_REQUESTED_AREAS`, the daily refresh.
  - Check: `npm run calc -- --area b1_0` writes `summary-b1_0.json` and the registry says `modeled`; a forced failure sets `failed` and keeps the old summary.
  - _Requirements: 10.1 to 10.6_

- [x] 4. Blocks on the pages
  - `useArea`, `AreaLine`, selector, "Another part of the city", request card, dashed outlines with status, per-block remembered zones, 3D header with selector and "+ see another part", 3D terrain by block.
  - Check: with two modeled blocks the selector appears on Home; `?area=b2_0` before it is modeled falls back to the main block; the 3D page opens a block with terrain only.
  - _Requirements: 11.1 to 11.8_

- [x] 5. Firecrawl client, credits and the search run
  - `firecrawl.ts`, `credits.ts`, `queries.ts`, `filter.ts`, `extract.ts`, `candidates.ts` (seen URLs), `run.ts` with single-flight, the daily loop at 7:00 Lima.
  - Check, with the stub: 3 searches, at most 4 reads, seen URLs are not read twice, a failed read is marked seen, the cap stops the run, credits add up by `creditsUsed` and by the estimate.
  - _Requirements: 1.1 to 1.10, 2.1 to 2.4_

- [x] 6. Locating and marks
  - `locate.ts` (abbreviations, crossing then first street, other district rejected, 1 request per second), `marks.ts` with the nine marks and their two-language texts.
  - Check: one fixture per mark gives that mark; the clean article gives none; the "quote not literal" rule at 60 % with at least 3 pairs.
  - _Requirements: 3.1 to 3.3, 4.1 to 4.3_

- [x] 7. Review and routes
  - `review.ts`, `GET /api/news`, `POST /api/news/search`, `POST /api/news/review`, team only, the merge at the end of a search.
  - Check: approve makes a `noticia` report and asks for a recalculation; a repeated approval gets 409; undo removes the report; an approval made during a search survives the merge; the candidate files answer 404.
  - _Requirements: 5.1 to 5.7, 6.1 to 6.4_

- [x] 8. News on the team page
  - Fill `NewsPanel`: candidates, marks, Approve, Place, Move, Hide, Undo, hide all marked, search buttons with the confirmation text, tab count, the place-on-map map.
  - Check: the confirmation text reads "up to ~26 of the N credits left" from the constants and the credits file; marked candidates sort after unmarked ones.
  - _Requirements: 7.1 to 7.6_

- [x] 9. Tests
  - Harness with the two stubs, the fixtures, the news and block tests, the Playwright scenarios of requirement 13.
  - Check: `npm test` and `npm run test:e2e` pass; block cropping tests skip with a message when the mosaic is missing.
  - _Requirements: 13.1 to 13.3_
  - [x] 9.1 Property test for Property 1: blocks tile the city. _Validates: Requirements 8.1, 12.1, 12.2_
  - [x] 9.2 Property test for Property 2: requesting a block is idempotent. _Validates: Requirements 9.1_
  - [x] 9.3 Property test for Property 3: the mosaic bounds the requests. _Validates: Requirements 9.2_
  - [x] 9.4 Property test for Property 4: request limits hold. _Validates: Requirements 9.3_
  - [x] 9.5 Property test for Property 5: an article is read once. _Validates: Requirements 1.4, 1.8_
  - [x] 9.6 Property test for Property 6: a run respects its limits and counts its credits. _Validates: Requirements 1.6, 2.1, 2.2_
  - [x] 9.7 Property test for Property 7: the article filter. _Validates: Requirements 1.5_
  - [x] 9.8 Property test for Property 8: the quote rule. _Validates: Requirements 4.1_
  - [x] 9.9 Property test for Property 9: location marks go to unlocated candidates only. _Validates: Requirements 4.2_
  - [x] 9.10 Property test for Property 10: abbreviations expand once. _Validates: Requirements 3.1_
  - [x] 9.11 Property test for Property 11: review keeps one report per approved candidate. _Validates: Requirements 5.2, 5.4 to 5.6_
  - [x] 9.12 Property test for Property 12: decisions survive the merge. _Validates: Requirements 1.9_
  - [x] 9.13 Property test for Property 13: marked candidates come last. _Validates: Requirements 7.1_

- [x] 10. The live search and final documents
  - Live search run once on 4 December 2026, with the user's OK and `FIRECRAWL_LIVE_TEST=1`: 10 new articles, 3 read (one site answered 403), 10 candidates, 19 credits. It showed that general phrases such as "las calles de Piura" got "not on the map" instead of "vague"; the vague rule now covers them. README, `.env.example` and `DATA-LICENSES.md` are updated.
  - Ask the user for permission to run one live search. If yes, run it once with `FIRECRAWL_LIVE_TEST=1` in the command, with `qdr:d`, and report counts and credits used (never the key or full articles). If no, say it was skipped.
  - Finish `README.md`: running locally, deploying on a VPS with the volume and HTTPS, connecting an assistant to the MCP server, the environment variables, requesting blocks. Check `.env.example` lists every variable the code reads (including the test-only ones).
  - Check `DATA-LICENSES.md` covers every source used.

- [x] 11. Final review and hand over
  - Not done: the `data-auditor`, `phone-visitor` and `health-official` agents run from Kiro. `npm test`, `npm run test:e2e` and `npm run build` were run for specs 5 and 6.
  - Run `data-auditor`, `phone-visitor` ("Request the block east of the main one and look at it in 3D") and `health-official` ("Review the news candidates and approve the ones that look right").
  - Run the whole checks again: `npm test`, `npm run test:e2e`, `npm run calc`, `npm run build`.
  - Tell the user which hooks are worth keeping enabled.
  - Report: what works, test results, the open questions and defaults used, what remains. Stop and wait for review.
