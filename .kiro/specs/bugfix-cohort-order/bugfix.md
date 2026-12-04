# Bugfix: mosquito cohorts emerged on the day their puddle dried

Found after spec 1 was handed over, on 3 December 2026, when the expected numbers of BRIEF.md section 4 were checked. Fixed in commit `fda5ad1` ("Follow the updated brief: one cohort rule, analysis window, zone positions and the basin recipe"), together with four smaller reading fixes found in the same review.

## Current behavior (before the fix)

- The cohort update ran first and the dry-cell check second, so on the day a puddle dried its cohorts still released adults before dying.
- With the stored weather backup and today set to 3 December 2026:
  - the 2023 warning came in week 10 (8 March 2023), 10 weeks ahead, instead of week 11 (18 March), 9 weeks ahead;
  - two expected numbers were tracked as known failures (`it.fails`) in `tests/calc-expected-numbers.test.ts`.
- Related readings that also differed from the expected values:
  - "the season" for the case-delay temperature and the exposure start used all simulated days;
  - the zone's "deepest 2 %" took the ceil(2 %)-th deepest cell;
  - recent reports for the priority started at today − 2;
  - duplicate places kept the first record's student count;
  - the blind-basin AUC came out about 0.01 high (0.659 now, 0.570 in 2023).

## Expected behavior

- WHEN a cell's end-of-day depth is below 2 cm, or the cell is river, THEN the system SHALL kill all its cohorts before anything emerges that day, and add no cohort.
- WHEN the cell holds water THEN the system SHALL update each cohort (progress + MDR(T), weight × pEA(T)^MDR(T)), release its remaining weight × the day's increase of the smoothstep fraction / (1 − the fraction before the day), and then add a new cohort with weight EFD(T) / max EFD.
- The system SHALL use the analysis window (today − 48 days to the last forecast day; 1 March to 30 June in 2023) for the case-delay temperature and the start of the exposure test.
- The system SHALL take the zone value at position floor(0.98 × N) − 1 of its N non-river values sorted from shallow to deep, count recent reports from today − 3, keep the larger student count of duplicate places, and follow the basin recipe of section 4 (disk dx² + dy² ≤ 9, Park–Miller draws x then y, river cells drawn again).

## Unchanged behavior

- WHEN the calculation runs on the stored weather THEN the system SHALL CONTINUE TO keep the worst daily mass balance error below 0.1 % (0.00022 %).
- WHEN the 35 seed reports are judged THEN the system SHALL CONTINUE TO hit 22 of 35 alone and 25 of 35 with earlier reports.
- WHEN the summary is written THEN the system SHALL CONTINUE TO give zone C4 the action "Remove breeding sites and fumigate before Dec 10; warn 4 schools, 2 universities or institutes and 1 market".

## Cause

BRIEF.md section 4 listed the cohort steps in an order that could be read two ways (update, then dry check). The expected 2026 values in the brief had also been taken from a newer live forecast than the stored weather backup. The brief now numbers the steps (dry check first) and gives the expected values for the stored weather.

## Fix

- `src/model/mosquito.ts`: one rule, dry check first; the `MOSQUITO_RULES` switch is gone.
- `src/model/analysis.ts`, `exposure.ts`: the analysis window.
- `src/model/run.ts`: the zone position rule.
- `src/model/places.ts`: duplicates.
- `src/model/measure.ts`: the basin recipe.

## Test

`tests/calc-expected-numbers.test.ts`, with the two `it.fails` turned back into normal tests. With the stored weather and today set to 3 December 2026:

| Value | Result |
|---|---|
| 2023 warning | week 11, 18 March, 9 weeks before the real peak |
| City mosquito peak | 11 December; cases from 27 December, week 52 |
| High zones | 6 (C4, E5, E7, E8, E4, C3) |
| Medium zones | 7 |
| Blind-basin AUC | 0.649 now, 0.565 in 2023 |

All 42 tests pass (`npm test`, 3 December 2026, 21:32).
