# Tasks: Health team and Brigade

Specs 1 and 2 are done. Commit after each numbered task.

- [ ] 1. Team access
  - `GET /api/brigade-code`, `src/ui/lib/team-fetch.ts`, `TeamSignIn`.
  - Check: no key or a wrong key gets 401 or 403; the right key gets the code; the code appears in no other response (check `/api/status`, `/api/reports`, the summary and `/data/...`).
  - _Requirements: 1.1 to 1.4_

- [ ] 2. Check the summary has what the team pages need
  - Compare `types.ts` with requirements 2a and 3 to 7: the zone count, hectares with water today per zone, the end-of-forecast flag, days to cases and the case week and date, the hit counts, rank, level, reasons and actions in both languages, `waterToday`, reports with `modelSaid` and `outcome`, pumps with `flowSource`, `measurement`, `replay2023`, rain source, dengue.
  - If a field is missing, add it in `src/model/analysis.ts` and `types.ts`, and run `npm test` and `npm run calc` again. Report the added fields in the hand-over.
  - _Requirements: 3.1, 6.1 to 6.4, 7.2_

- [ ] 3. Headlines, tabs and the priority list
  - `Headlines` (the five figures of requirement 2a), `Tabs`, `PriorityList`, `PriorityRow`, `ZoneDetail`, the priority rule text.
  - Check: the order matches the summary's rank; a high zone is never listed below a medium one; "Show more zones" adds 10. On the 3 December 2026 summary the headlines read: peak 13 Dec, cases from 29 Dec (week 52, 16 days after the peak), "5 + 8 of 64", the count of zones with 1 ha or more of water, and "22 of 35" with "25 of 35" beside it (within the model tolerances). "or later" appears only when the summary's end-of-forecast flag is set.
  - _Requirements: 2.1, 2.2, 2a.1 to 2a.5, 3.1 to 3.5_

- [ ] 4. Team map
  - `TeamMap` with level fills, "C4 · 1" labels, route outline, tap to select.
  - Check: labels hide below zoom 13.25; a route of 2 zones is outlined.
  - _Requirements: 4.1 to 4.3_

- [ ] 5. Route builder and brigade link
  - `RouteBuilder`, `RouteBar`, `BrigadeLink`: order, remove, date, brigade name, link, copy, open, WhatsApp, warning.
  - Check: the link has `route`, `date`, `brigade` (encoded) and `c`; "Copied ✓" shows after copying.
  - _Requirements: 5.1 to 5.6_

- [ ] 6. "Did we get it right?"
  - `Accuracy`, `ReportTable`, `lib/verdict.ts`, forecast to check later, where the model fails.
  - Check: every number equals the summary's; the verdict reads "a bit better than chance" at 0.65.
  - _Requirements: 6.1 to 6.5_

- [ ] 7. "What the server found"
  - `NewsPanel` (empty state until spec 6), `UpdatesPanel` with the six rows, recalculate button with status polling.
  - Check: "Recalculate now" starts a run, the row shows running then done; non-team visitors do not see the button.
  - _Requirements: 7.1 to 7.3_

- [ ] 8. Brigade route
  - `/brigade` page: parse the link, `RouteList`, progress, date warning, sample route card, unknown zone ids, Directions link.
  - Check: a link with `route=C4,E5,ZZ` shows 2 stops and a note about `ZZ`; an empty route shows the sample card with the 3 top zones.
  - _Requirements: 8.1 to 8.5_

- [ ] 9. Stop screen and sending
  - `StopScreen`, the three questions, `brigade-state.ts`, GPS, queue, done stops, `DaySummary`.
  - Check, with GPS mocked: depth 30 and 2 tires with the fix inside sends a water and a containers report; None with the fix inside and model water sends a dried report; a missing fix sends the zone center with the approximate flag and the note "location: zone center".
  - _Requirements: 8.6, 8.7, 9.1 to 9.8_

- [ ] 10. Tests
  - Playwright scenarios and HTTP tests from requirement 11.
  - Check: `npm test` and `npm run test:e2e` pass.
  - _Requirements: 11.1, 11.2, 10.1 to 10.3_

- [ ] 11. Review with the agents and hand over
  - Run `health-official` with: "Plan this week's fumigation route for the three most urgent zones and explain why." Run `phone-visitor` with a brigade task: "Open the brigade link from the team page and report water at the first stop." Fix what blocks. Put the rest in front of the user.
  - Update the README (team key, brigade link).
  - Report: what works, test results, the two open questions and the verdict wording choice. Stop and wait for review.
