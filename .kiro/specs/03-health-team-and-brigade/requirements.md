# Spec 3: Health team and Brigade

Work order step 3 (BRIEF.md section 15): the Health team page and the Brigade page.

Source of truth: BRIEF.md sections 6 (Health team, Brigade), 7 (Team map), 11 (`/api/brigade-code`, team access, reports), 12, 14. Specs 1 and 2 must be done: these pages read the summary and send reports through the existing API.

Done means: a health official signs in with the team key, sees the ranked zones with reasons, builds a route and a brigade link, a brigade opens the link on a phone, walks the stops and sends reports that show as confirmed, and the team page shows how often the model is right.

## Scope decisions

- The News section of "What the server found" is built here as a screen that reads `GET /api/news` and shows an empty state ("news search not connected yet", both languages) while that route does not exist. Spec 6 fills it with candidates and actions.
- The Updates section shows its rows from files and the status API. The Sentinel-1 radar row says "not connected yet" until spec 4. Cerca Perú always says "not connected yet" (brief).
- "Minsa (entered by hand)" and "pumps (by hand)" are shown read-only: the value, its date, its source link and how it is updated (by editing the data file and redeploying). The brief names no entry form (open question 2).

## Requirement 1: team access

**User story:** As a health official, I want to unlock the team features once on my device, so I can review and recalculate without typing the key again.

1. THE SYSTEM SHALL show the Health team page to everyone with a sign-in box for the team key. Until a valid key is saved, THE SYSTEM SHALL hide the team-only controls (recalculate, news review, brigade code).
2. WHEN the key is entered THE SYSTEM SHALL check it with `GET /api/brigade-code` (team only) and, if accepted, remember it on that device and send it as the `x-team-key` header on team-only calls.
3. WHEN the server answers 401 or 403 to a saved key THE SYSTEM SHALL forget the key and show the sign-in box again with a plain message.
4. WHEN `GET /api/brigade-code` is called by the team THE SYSTEM SHALL return the brigade code. THE SYSTEM SHALL answer anyone else with 401 or 403 and never include the code in any other response.

## Requirement 2: headline figures and tabs

1. THE SYSTEM SHALL show five headline figures (requirement 2a) and three tabs: "Priorities and route" (Priorities, then Route), "Did we get it right?", and "What the server found" with a count of news waiting for review (News, then "Other sources for the calculation" with Updates).
2. THE SYSTEM SHALL show the calculation status line (spec 2) on the page.

## Requirement 2a: the five headline figures

All five come from the summary and none is typed into the page.

1. THE SYSTEM SHALL show the city's mosquito peak date, and add "or later" ("o después") when the forecast flag says the peak falls at the end of the forecast.
2. THE SYSTEM SHALL show the date cases start rising, with its epidemiological week and the days after the mosquito peak (for example "29 Dec · week 52 · 16 days after the peak", with the numbers from the summary).
3. THE SYSTEM SHALL show the zones with high plus the zones with medium alert in the next 2 weeks, as "5 + 8" of the zone count (the number of zones in the summary, 64 for the main block), with the words "high" and "medium" beside the numbers.
4. THE SYSTEM SHALL show the number of zones with 1 hectare or more of water today.
5. THE SYSTEM SHALL show the hits of the model alone as "22 of 35" (hits of judged reports), with the count with earlier reports beside it, labeled in words ("with earlier reports: 25 of 35"). These are the summary's measured values and SHALL NOT be written as constants.

## Requirement 3: priorities

1. THE SYSTEM SHALL show the ranked list from the summary: the top 10, with "Show more zones" adding 10, each row with rank, zone, reference place, level chip (with its word), a water chip when today's deepest is 10 cm or more, the reasons, the action, and a checkbox that adds the zone to the route.
2. THE SYSTEM SHALL sort by alert level then score, as the summary gives it, and SHALL NOT re-rank on the page.
3. THE SYSTEM SHALL show the priority rule as "our own rule" with its formula in plain words.
4. THE SYSTEM SHALL show the team map (requirement 4) and a detail panel for the chosen zone (water by day, mosquitoes by week, exposed places, reports with what the model said, pumps with measured or assumed flow).
5. THE SYSTEM SHALL show reasons and actions in the chosen language, as the server built them.

## Requirement 4: team map

1. THE SYSTEM SHALL fill zones by level (fuchsia high, amber medium), label the listed zones "C4 · 1" (zone and rank), and outline the route in ink.
2. THE SYSTEM SHALL use the map foundation of spec 2 (gray tiles, darkened outside the block, zone labels hidden below zoom 13.25).
3. WHEN a zone is tapped THE SYSTEM SHALL select it in the list and the detail panel.

## Requirement 5: route and brigade link

1. THE SYSTEM SHALL list the chosen zones in order, remember them on the device, and let the team reorder and remove them.
2. WHILE at least one zone is checked THE SYSTEM SHALL show a floating route bar.
3. THE SYSTEM SHALL offer a date (default tomorrow) and an optional brigade name.
4. THE SYSTEM SHALL build the link `brigade?route=C4,E5&date=<date>&brigade=<name>&c=<brigade code>`, with the name URL-encoded and the code read from `GET /api/brigade-code`.
5. THE SYSTEM SHALL offer "Copy link" (showing "Copied ✓"), "Open as health brigade ›" and "Send via WhatsApp" (a `wa.me` link with the text and the link).
6. THE SYSTEM SHALL warn that the link carries the brigade code and should go only to brigade members.

## Requirement 6: "Did we get it right?"

1. THE SYSTEM SHALL show from the summary: hits alone and with reports, false alarms, missed puddles, blind basins with the AUC and the fixed verdict wording ("a bit better than chance" at 0.65), press places wet of total, the 2023 warning (weeks of warning and peak week).
2. THE SYSTEM SHALL show a forecast to check later: the city mosquito peak and the date cases should start, with the sentence that this is a forecast and that the dates move with each new weather forecast.
3. THE SYSTEM SHALL show a report-by-report table: report, zone, type, date, what the model said, what the report said, the outcome (hit, false alarm, missed), with ✓ marks.
4. THE SYSTEM SHALL show where the model fails: the known limits of the brief, and the misses listed in the table.
5. THE SYSTEM SHALL read every number from the summary (see `honest-numbers.md`).

## Requirement 7: "What the server found"

1. THE SYSTEM SHALL show the News section: the count waiting for review, the candidate list when `GET /api/news` exists, and the empty state while it does not (see scope decisions).
2. THE SYSTEM SHALL show the Updates section with these rows: the daily calculation (when, how long, reports used, and "Recalculate now" for the team, which calls `POST /api/recalculate`), the rain forecast (source, date and time of the last response, and whether the live request or the backup was used), Minsa (week, source, how it is updated), pumps (each pump with active status, flow, and "assumed" flagged where `q_origen` starts with "supuesto"), the Sentinel-1 radar ("not connected yet"), and Cerca Perú ("not connected yet").
3. THE SYSTEM SHALL show the recalculation result (done, failed, running) from `GET /api/status`.

## Requirement 8: Brigade route and stops

**User story:** As a brigade member, I want to open a link and walk a list of zones on my phone, so I can report at each stop without extra steps.

1. THE SYSTEM SHALL open `brigade?route=C4,E5&date=<date>&brigade=<name>&c=<code>` and show the route as numbered stops with progress.
2. WHEN the route's date differs from today THE SYSTEM SHALL show a warning.
3. WHEN the route is empty THE SYSTEM SHALL show a card with a button that opens a sample route of today's 3 highest-priority zones.
4. THE SYSTEM SHALL ignore unknown zone ids in the route and say so.
5. THE SYSTEM SHALL show for each stop its action and a "Directions" link ("Cómo llegar") to Google Maps walking directions to the zone center.
6. WHEN a stop opens THE SYSTEM SHALL show "What to do here" (the action, 2 places, 2 reports to verify, the model's water there), try the GPS on its own, and ask the questions of requirement 9.
7. THE SYSTEM SHALL store done stops per route and date on the phone, and show a summary when the day's route ends (stops done, reports sent, containers counted, actions done).

## Requirement 9: the stop form and what it sends

1. THE SYSTEM SHALL ask "Is there water in the street?" with the choices None, Puddle 5, Ankle 12, Mid-calf 30, Knee 50, Waist 100 cm.
2. THE SYSTEM SHALL offer container counters (bucket, tire, tank, other) with + and −.
3. THE SYSTEM SHALL ask "What was done?" with checkboxes: breeding sites removed, fumigated, residents or school warned.
4. WHEN the visitor taps "Send and continue" THE SYSTEM SHALL send, with origin `brigada`, the brigade code from the link, and today's date:
   1. a water report when the depth is above 0;
   2. a "dried up" report only when None is chosen, the GPS is inside the zone, and the zone had model water of 2 cm or more or a puddle report;
   3. a containers report when any were counted.
5. THE SYSTEM SHALL put in the note the brigade name, the route date, the actions done and, when the GPS fix is missing or outside the zone, "location: zone center".
6. WHEN the GPS fix is missing or outside the zone THE SYSTEM SHALL send the report to the zone center with `approx_location` set.
7. WHEN a send fails for network reasons THE SYSTEM SHALL use the same waiting queue as the report page (spec 2) and move to the next stop.
8. WHEN the server stores a `brigada` report with the right code THE SYSTEM SHALL show it as confirmed after the next calculation, and with a wrong or missing code as a resident report (spec 2 rule, checked here through the pages).

## Requirement 10: language, layout and accessibility

1. THE SYSTEM SHALL show all texts of both pages in both languages, using the dictionary of spec 2.
2. THE SYSTEM SHALL design the Brigade page for phones first (buttons at the bottom within thumb reach, large targets), and the Health team page for desktop first and usable on phones.
3. THE SYSTEM SHALL pair every color with a word and label every control.

## Requirement 11: tests for this step

1. THE SYSTEM SHALL have Playwright scenarios: the team page ranks zones by level then score; a route is built and its brigade link has the right parts; the link opens the brigade page with the stops; a brigade report with the code shows as confirmed in the zone after a calculation, and one with a wrong code shows as a resident report; the sample route opens when the link has an empty route; every text in both languages; no console errors.
2. THE SYSTEM SHALL have HTTP tests: `GET /api/brigade-code` answers only the team; the code is not in any other response; reports with and without the code are stored as brigade and resident.

## Open questions

1. **"Minsa" and "pumps" entered by hand.** The brief says they are updated by hand and names no form. Default: read-only display with the date and the instructions to edit the file (the files in `assets/` are read-only for us, so a person edits them outside this build).
2. **Team sign-in check.** The brief has no "who am I" route. Default: `GET /api/brigade-code` is the check.
