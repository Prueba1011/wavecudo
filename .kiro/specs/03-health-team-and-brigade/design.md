# Design: Health team and Brigade

Source: BRIEF.md sections 6, 7, 11, 12. Steering: `ui-design.md`, `honest-numbers.md`, `guardrails.md`.

## Overview

Two new pages on top of spec 2. They read the same summary and write only through `POST /api/reports` and `POST /api/recalculate`. One new route: `GET /api/brigade-code`.

```
/team ── summary (ranking, measurement, zones, pumps) ── GET /api/status ── GET /api/news (404 until spec 6)
      ── team key (localStorage) ─► x-team-key ─► /api/brigade-code, /api/recalculate
      ── route (localStorage) ─► brigade link

/brigade?route=…&c=… ── summary (zone actions, places, reports) ── GPS ── POST /api/reports (origin brigada, brigade_code)
                      ── done stops (localStorage, per route and date)
```

## Pages and components

| Page | Components in `src/ui/team/` and `src/ui/brigade/` |
|---|---|
| `/team` | `TeamPage`, `TeamSignIn`, `Headlines`, `Tabs`, `PriorityList`, `PriorityRow`, `ZoneDetail`, `TeamMap`, `RouteBuilder`, `RouteBar`, `BrigadeLink`, `Accuracy`, `ReportTable`, `NewsPanel` (empty state), `UpdatesPanel` |
| `/brigade` | `BrigadePage`, `RouteList`, `SampleRouteCard`, `StopScreen`, `WaterQuestion`, `ContainerCounters`, `ActionsDone`, `DaySummary`, `brigade-state.ts` |

Shared with spec 2: `useSummary`, i18n dictionary, `BaseMap`, `ZoneLayer`, `report-queue.ts`, the status line.

## Decisions

**Team key storage.** `localStorage` key `wavecudo.teamKey`. `TeamSignIn` calls `GET /api/brigade-code` with the key. A 200 saves it. `teamFetch()` in `src/ui/lib/team-fetch.ts` adds the header and clears the key on 401 or 403.

**Brigade code route.** `src/app/api/brigade-code/route.ts` uses `team-auth.ts` from spec 2. It returns `{ code }`. It is the only route that returns the code.

**Route state.** `wavecudo.route` holds an ordered array of zone ids, `wavecudo.route.date` and `wavecudo.route.brigade`. The link is built with `URLSearchParams`, so names with spaces or accents are encoded. The route string is `C4,E5` joined with commas and not encoded (brief format), with `encodeURIComponent` on the name only.

**WhatsApp link.** `https://wa.me/?text=<encoded text and link>`. The text is in the chosen language. It names the date and the zones.

**Ranking.** The summary gives each zone's `rank`. The page sorts by `rank` ascending and shows the first 10. It does not compute scores. The detail panel reads the zone object directly.

**Team map.** `TeamMap` draws zones with Leaflet GeoJSON-like rectangles (zones are rectangles in lat/lon from the summary bounds). Fill by level. Route zones get an ink outline and a numeric order badge in the label. The label text is `"C4 · 1"` for ranked zones in the visible list, and just `"C4"` otherwise.

**Accuracy block.** All figures come from `summary.measurement` and `summary.replay2023`. The verdict wording is a function of AUC ranges in one place (`lib/verdict.ts`): below 0.5 "worse than chance", 0.5 to under 0.6 "barely better than chance", 0.6 to under 0.7 "a bit better than chance", 0.7 and above "clearly better than chance". The brief fixes only the 0.65 case. Adding the other bands is our wording; list it in the hand-over report as a choice to confirm.

**Report table.** Built from the zones' `reports` arrays (each has `modelSaid`, `type`, `date`, `outcome` computed in spec 1's measurement). If spec 1's summary lacks `outcome` per report, add it there (small change in `analysis.ts`) and mention it in the hand-over.

**Updates rows.** Each row has a title, status, details, and a source link when the data has one. The rain row uses `summary.rain.source` and the weather response's `descargado` or the saved file time. The pumps row reads `summary.pumps` (with `flowSource` and the assumed flag). The Minsa row reads `summary.dengue` (week, source).

**Brigade stop logic** (`brigade-state.ts`, pure and unit-checked through the page):
- `buildReports(stop, answers, fix)` returns the list of reports to send, following requirement 9.4. It returns an empty list when depth is None and there is no containers count and the dried condition is not met. The user can still tap "Send and continue" to mark the stop done.
- GPS fix inside the zone means inside the zone's bounds. Outside or missing sends the zone center with `approx_location: true` and the note "location: zone center".
- The "dried up" condition uses the zone's `waterToday` (the summary's deepest cm today, 2 cm or more) or a water report of the zone in the last 3 days.
- The note is `brigade name · route date · actions` plus the location note, capped at 240 characters (the server also caps).

**Done stops.** `wavecudo.brigade.<route>.<date>` stores `{ done: string[], sent: number, containers: number, actions: Record<string,number> }`. The day summary reads it.

**Google Maps link.** `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lon>&travelmode=walking`, from the zone center.

**Offline.** Reports go through the same queue as the report page. The stop screen shows the queue size.

**Sample route.** The first 3 zones by `rank`.

## Security notes

- The brigade code travels in the link, so anyone with the link can send confirmed reports. This is the brief's design. The page warns the team (requirement 5.6). The brigade code is never in the summary or in any public file.
- The team key sits in `localStorage` on the team's own devices. It is sent only to same-origin routes.
- The brigade page validates the route string against the summary's zone ids before use. Unknown ids are dropped.

## Testing strategy

Playwright scenarios at phone and desktop sizes with GPS mocked inside and outside the zone, and the camera not needed. Server-side checks through HTTP tests. The "confirmed after a calculation" scenario runs a real calculation on the pinned day: the test posts the report and triggers `POST /api/recalculate` with the team key, waits for the status to say done, then reloads My zone. The wrong-code scenario checks the resident status the same way.
