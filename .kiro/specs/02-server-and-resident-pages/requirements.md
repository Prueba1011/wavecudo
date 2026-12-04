# Spec 2: server and resident pages

Work order step 2 (BRIEF.md section 15): server, reports API, scheduler; Home, My zone and Report with their maps.

Source of truth: BRIEF.md sections 5 ("When it runs"), 6 (shared header, language, Home, How it works, My zone, Report), 7 (maps, except the team and news maps), 11, 12, 13 (jobs, deployment), 14. Spec 1 must be done: the pages read its summary.

Done means: a visitor opens Home on a phone, finds a zone, reads the alert, opens My zone, sends a report, and the report shows in the zone as "not verified". The scheduler keeps the summary fresh. Playwright scenarios and HTTP tests pass.

## Scope decisions

- **How it works** is not listed in the work order, but Home links to it and it reads the summary. It is built here (open question 1).
- Header links to pages that later specs build (Health team, 3D map, AI agents) point to placeholder pages that say, in both languages, that the page is not available yet. Each later spec replaces its placeholder.
- The block selector, `?area=`, "Another part of the city" and the block request flow belong to spec 6. The pages read `summary-b0_0.json` only, through a function that takes a block id, so spec 6 adds blocks without rewriting pages.
- News, MCP, brigade page and 3D page are not here.

## Requirement 1: shared frame, language and status

**User story:** As a visitor, I want the same header, language and loading behavior on every page, so I can move through the app without relearning it.

1. THE SYSTEM SHALL show a header with the WAVECUDO mark (WAVE in blue, CUDO in fuchsia), the page's role (Home and How it works show the mark alone), links to Home, How it works, Health team, 3D map and AI agents, and the language button.
2. THE SYSTEM SHALL show on the report page a compact bar: mark, a back link to the zone or Home, reports waiting to be sent, language, hand switch.
3. WHEN a page loads THE SYSTEM SHALL pick the language from `?lang=es|en` (and remember it), then the visitor's ES/EN choice (remembered on the device), then the browser language.
4. WHILE data loads THE SYSTEM SHALL show a "Loading…" line. Fetches SHALL have a timeout and retry. After 8 s the line SHALL say to reload if it takes more than half a minute.
5. THE SYSTEM SHALL show on Home, My zone (and later Health team) a calculation status line, checked every 20 s: "a new calculation is ready · refresh", or "recalculating in N min".
6. THE SYSTEM SHALL show every interface text in both languages. Place names, institutions, news quotes and notes stay as they are.
7. THE SYSTEM SHALL lay out from 360 px phones to desktop, with action buttons at the bottom within thumb reach on phones.

## Requirement 2: data routes and files

1. THE SYSTEM SHALL serve only public files: pages, styles, scripts, the summaries, the blocks registry (when it exists), each block's terrain and summary, the data files of `assets/data/` that the pages need, and report photos.
2. WHEN a request names a key file, server code, the runtime reports file, candidate files, `.env*`, `.brigade` or any path outside the allow-list THE SYSTEM SHALL answer 404, also for HEAD.
3. THE SYSTEM SHALL send `Cache-Control: no-cache` on every response.
4. THE SYSTEM SHALL serve report photos by a route that reads `photos/<12 hex>.jpg` from the data folder and nothing else.

## Requirement 3: reports API

1. WHEN `GET /api/reports` is called THE SYSTEM SHALL return all reports, without photos.
2. WHEN `POST /api/reports` is called THE SYSTEM SHALL validate and store one report with the fields, limits and rules of BRIEF.md section 11: `type, lat, lon, date, origin, depth_cm, approx_depth, containers, photo, source_url, note, precision, approx_location, brigade_code`.
3. IF the body is empty or over 600,000 bytes THEN THE SYSTEM SHALL answer 413. IF a field is invalid THEN it SHALL answer 400 with a Spanish message. IF an address sends more than 40 accepted reports in 10 minutes THEN it SHALL answer 429.
4. WHEN `date` is missing THE SYSTEM SHALL use today's Lima date. THE SYSTEM SHALL accept any valid date (the phone limits it to today).
5. WHEN `origin` is not one of `gps, map, brigada, noticia` THE SYSTEM SHALL store `map`.
6. WHEN a `brigada` report carries the right brigade code THE SYSTEM SHALL store it as a brigade report. WHEN the code is wrong or missing THE SYSTEM SHALL store it as a resident report.
7. WHEN a photo arrives THE SYSTEM SHALL check it is a JPEG by its first bytes and store it as `photos/<12 hex>.jpg`.
8. THE SYSTEM SHALL strip `<` and `>` from the note, cap it at 240 characters, and accept `source_url` only as http:// or https:// followed by 4 to 300 characters without spaces, `<`, `>` or quotes.
9. THE SYSTEM SHALL require finite numbers inside the Piura box (latitude −5.30 to −5.10, longitude −80.75 to −80.52), and SHALL cap `precision` at 100,000 after rounding.
10. THE SYSTEM SHALL keep the first 30 valid container types and drop invalid ones. IF no container type is valid THEN a containers report SHALL fail.
11. WHEN a report is stored THE SYSTEM SHALL mark a recalculation as asked, with the 2-minute wait that restarts with each new report.
12. THE SYSTEM SHALL create the brigade code (8 random hex characters) on first start and keep it in `.brigade`, outside the repository.

## Requirement 4: status, recalculation and team access

1. WHEN `GET /api/status` is called THE SYSTEM SHALL return the last calculation (when, how long, reports used), a pending one, and whether one is running.
2. WHEN `POST /api/recalculate` is called by the team THE SYSTEM SHALL run a calculation now.
3. THE SYSTEM SHALL accept a "team only" call only when it carries the team key (`TEAM_KEY`, sent as a header) or comes from the server machine itself, and SHALL answer 401 or 403 to others. IF `TEAM_KEY` is empty THEN only the server machine SHALL be accepted.
4. THE SYSTEM SHALL compare keys in constant time and never write a key to a log or a response.

## Requirement 5: scheduler and calculation worker

1. THE SYSTEM SHALL start the scheduler once per server process from `instrumentation.ts`, and check every 15 s.
2. WHEN the summary is missing, lacks a generation time, is from an earlier Lima date, is more than 6 hours old (from its generation time), or 2 minutes have passed since the last new report (each new report restarts the wait) THE SYSTEM SHALL run a calculation.
3. THE SYSTEM SHALL run the calculation in a worker thread, one at a time, guarded by a lock file in the data folder, and stop it after 900 s.
4. IF a run fails THEN THE SYSTEM SHALL keep the previous summary and check the run conditions again at the next check. A run asked for by reports SHALL wait for another report, the 6-hour mark or a new day.
5. WHEN a run ends THE SYSTEM SHALL replace the summary atomically, record who started it, and make the new summary visible to the status line.
6. WHEN the server starts without a summary THE SYSTEM SHALL calculate at once, and pages SHALL show a plain "calculating, try again in a minute" state until the file exists.

## Requirement 6: Home

1. THE SYSTEM SHALL show the city alert as a risograph poster band: the top line "Piura · Castilla · Veintiséis de Octubre" with the short date at the right; the kicker "ALERTA DE ZANCUDO EN LA CIUDAD" ("CITYWIDE MOSQUITO ALERT"); the level word ("ALTA", "MEDIA", "BAJA"; high when any zone is high, medium when any is medium, else low); the date of the mosquito peak as a giant number with the month beside it; and one sentence with the counts of zones and the peak date, adding " or later" when the peak is at the end of the forecast.
2. THE SYSTEM SHALL show the two waves as three columns (Water: storm date and mm; Mosquitoes: peak date; Cases: from date) and one small chart with water by day (blue) and mosquitoes by week (fuchsia) on one date axis, each at its own scale, today as a dotted line, the forecast shaded, and the start of cases as an amber dashed line only when it falls inside the chart.
3. THE SYSTEM SHALL offer "How is your zone doing?": address search by Nominatim (at least 3 characters, up to 6 results, only those inside the zones, bounded to the block, at most one request per second, generic User-Agent), and "Use my location" (GPS).
4. THE SYSTEM SHALL show the area line, the play timeline and the zone map (requirement 9) with a pull-up card: tap a zone to see its name and reference place, level chip, a mini two-waves chart, one sentence on what is coming and what to do, and the buttons "Report here" and "See my zone".
5. THE SYSTEM SHALL remember the zone last opened in My zone (or last reported) and open its card on arrival.
6. THE SYSTEM SHALL show "What to do at home this week" as three numbered steps, the six role cards, and a footer with the calculation status, terrain and rain source.
7. THE SYSTEM SHALL read every number from the summary.

## Requirement 7: How it works

1. THE SYSTEM SHALL explain the chain in 6 steps (rain, terrain, water in the street, mosquito, people exposed, priorities and route).
2. THE SYSTEM SHALL show what corrects the calculation as 6 cards (resident reports, brigades, news, satellite radar with the 26 November 2026 storm showing almost 0 hectares, dengue cases, AI agents).
3. THE SYSTEM SHALL show how often the model is right (hits, AUC with a plain verdict, press-reported flooded places, the 2023 warning), read from the summary, and say the priority rule is our own.
4. THE SYSTEM SHALL list what runs automatically, the known limits (short downtown floods missed with 30 m terrain, pumping data partly assumed, the scheme gives where and how long but not arrival times, each city block is calculated on its own, the 2023 replay covers the main block) and a glossary.

## Requirement 8: My zone

1. WHEN `zone?z=E7` opens THE SYSTEM SHALL remember the zone on the device. IF the id is missing or unknown THEN it SHALL offer the zone list and the search.
2. THE SYSTEM SHALL show the zone's alert as a poster band (level; the giant peak date when the peak is still ahead and the level is low or higher; a sentence about the peak) and the two waves for the zone.
3. THE SYSTEM SHALL show "What to do" as numbered steps. At high or medium level: "Before <peak − 3 days>" (today + 7 when the peak is missing; "Now, this week" once that date has passed) three steps: empty, scrub and cover containers; repellent and bed nets; fever with body aches means the health center, no self-medication. At low or no level: one step, "Once a week, check containers". Then, when they apply: "Do not walk through the water" (today's deepest 10 cm or more), "More rain is coming" (next 7 days' deepest more than today's + 5 cm), and "Report what you see".
4. WHEN the zone has water reports from the last 10 days THE SYSTEM SHALL show a reports card: how many the model missed (or "The model showed it too"), and whether a "dried up" report from the last 10 days exists, or a request for one.
5. THE SYSTEM SHALL show the zone map (requirement 9) with layer buttons "Water today" and "Mosquitoes" (mosquitoes first when the level is low or higher and today's deepest is under 10 cm), a legend and tappable markers.
6. THE SYSTEM SHALL show mosquitoes by week as bars: past and current weeks solid fuchsia, forecast weeks with a halftone pattern, this week outlined.
7. THE SYSTEM SHALL show places with many people (up to 6, then "and N more"), with water or mosquitoes nearby and a link when the press reported them flooded.
8. THE SYSTEM SHALL show reports (up to 8) with status chips, origin, source link, "the model said X cm" and the note (first 140 characters).
9. THE SYSTEM SHALL show "How sure is this?" with the hit counts, and the district's dengue data from Minsa (cases, rate per 100,000, the text "Minsa marks districts above 30 in red", the week's cases, the source, and that official data stops at the district).
10. THE SYSTEM SHALL offer sharing (system share sheet, or copy the link) and keep "Report here" fixed at the bottom.

## Requirement 9: maps

1. THE SYSTEM SHALL use Leaflet 1.9.4 with OpenStreetMap tiles in cool gray (`grayscale(1) sepia(.12) contrast(1.05) brightness(1.04)` on the tile pane), pan, pinch zoom, + and − buttons and, on zone maps, a "back to the starting view" button. The mouse wheel SHALL zoom only after a click on the map, and stop when the pointer leaves it.
2. WHEN a 64-zone map or the report map shows the area THE SYSTEM SHALL darken the outside of the modeled block (45 % ink), draw a dark border and the label "MODELED AREA · 4.2 × 4.1 KM".
3. THE SYSTEM SHALL draw zones with thin lines and small monospace labels at their northwest corner, hidden below zoom 13.25 on the Home map.
4. THE SYSTEM SHALL draw the water layer in 4 classes (2–10 cm, 10–30 cm, 30–50 cm, over 50 cm, light to dark blue) and the mosquito layer in 3 classes (few, quite a few, many, light to dark fuchsia), interpolated bilinearly between cell centers at 6 pixels per cell, with the lowest class fading in over its edge, multiply-blended so streets stay readable, purple where both overlap, river cells clear, each image built once per page load.
5. THE SYSTEM SHALL provide the Home map play: a play button and a week slider from the first visible week to the alert, labels like "Semana 47 · 22 nov.–28 nov." / "Week 47 · Nov 22–Nov 28" with "this week" or "forecast" when it applies, a figure caption that follows ("Fig. 1 · the 64 zones, week 47"), 1.1 s per step, stopping at "Alert: next 2 weeks · water today", the default view, where alert zones show their name in solid ink (many mosquitoes) or boxed (quite a few).
6. THE SYSTEM SHALL provide the zone map: fits the zone with neighbors at the edges, pumps within about 1 km, a thick border on the zone, its name in an ink chip, the layer, and markers that show their text when tapped: school or university (blue square), health center (white circle with a fuchsia cross), market (amber square), water report (blue drop), containers (amber circle), dried (white circle), pump (green circle with B).
7. WHEN the visitor taps outside the block on the Home map THE SYSTEM SHALL show a short note that only the main block is modeled so far (spec 6 replaces it with the block request).

## Requirement 10: Report

1. THE SYSTEM SHALL show three big buttons with subtitles: "Hay agua en la calle" ("There is water in the street"), "Recipientes con agua" ("Containers with water"), "Ya se secó" ("It dried up"), on the side of the holding thumb, with a left/right-hand switch remembered on the device.
2. THE SYSTEM SHALL offer the back camera and "Upload photo" on every photo step.
3. WHEN reporting water THE SYSTEM SHALL ask for an optional photo, then the depth with the body scale (puddle ~5 cm, ankle ~12, mid-calf ~30, knee ~50, waist ~100).
4. WHEN reporting containers THE SYSTEM SHALL require a photo, then one tap on each container with its type (bucket, tire, tank, other) and undo, and the uploaded photo SHALL carry the tap marks. IF the camera fails to open THEN a "sample yard" drawing SHALL let people try it, and it stays on the phone.
5. THE SYSTEM SHALL show the map step with the help line "Tap the map where it is, or use your GPS", where a tap places a draggable pin, "My GPS", "See the whole city" and "Zoom to zone E7".
6. THE SYSTEM SHALL accept points anywhere in Piura (latitude −5.30 to −5.10, longitude −80.75 to −80.52), keep points outside the modeled block, and refuse on the phone a point outside Piura from GPS, a tap or a dragged pin.
7. THE SYSTEM SHALL offer "When": today, yesterday, two days ago, other date (up to today), and a "From a news story" fold-out with its link (origin `noticia`).
8. THE SYSTEM SHALL reduce photos to 800 px at JPEG quality 0.7.
9. WHEN the phone is offline, or the server answers an error other than 400 or 413, THE SYSTEM SHALL keep the report on the phone, retry it on load and when the connection returns (on a retry, 429 and 5xx stay queued, other errors count as rejected), and show how many wait and how many the server rejected. WHEN the phone is out of storage THE SYSTEM SHALL say "try without a photo".
10. WHEN the report is sent THE SYSTEM SHALL show: what was reported and in which zone, what it changes (different per type), its status and when it expires, "the map updates in about 3 minutes", and buttons "See zone <id>" (or "See the map" when no zone is known) and "New report".
11. THE SYSTEM SHALL remember the last reported zone for Home.

## Requirement 11: deployment

1. THE SYSTEM SHALL build with `output: "standalone"` and ship a multi-stage `Dockerfile` (Node 22) and a `docker compose` file with a volume at `DATA_DIR`.
2. THE SYSTEM SHALL download the terrain mosaic into the volume on first start when it is missing.
3. THE SYSTEM SHALL set `NODE_OPTIONS=--use-system-ca` in the image.
4. THE SYSTEM SHALL describe running locally and deploying on a VPS in `README.md`.

## Requirement 12: tests for this step

1. THE SYSTEM SHALL have HTTP tests for report validation (types, numbers, dates, box, size, rate limit, brigade code), team-only routes, private files answering 404 (also HEAD), and the scheduler conditions (missing summary, earlier date, 2-minute wait).
2. THE SYSTEM SHALL have Playwright scenarios at phone and desktop sizes: Home loads the alert, the two waves and the map; play walks the weeks and stops at the alert; tapping a zone opens its card; search and GPS (mocked) choose a zone; My zone shows its alert, steps, layers and markers with their texts; the report flow for each type with the camera mocked places a pin, sends and shows "not verified" in the zone; offline, a report waits and is sent when the connection returns; every page is free of untranslated text in English and Spanish; the browser console is free of errors.

## Open questions

1. **How it works** is placed in this step. Default: yes, because Home links to it.
2. **Placeholder pages** for Health team, 3D map and AI agents until their specs. Default: one simple "not available yet" page each, in both languages.
3. **Wire values of report `type`.** The brief names no values for the API. Default: `charco`, `recipientes`, `seco` as in the seed file, mapped to `water`, `containers`, `dried` in code.
4. **Test server.** Default: the test harness starts the real Next.js server on a free port with a temporary `DATA_DIR`. First-request compile time is accepted.
5. **Browser calls to Nominatim and map tiles in tests.** The browser calls them directly, so Playwright answers them with `page.route` stubs. No environment variable is needed for this. (Server-side calls, such as news locating in spec 6, do need one.)
