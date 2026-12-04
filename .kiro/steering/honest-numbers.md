---
inclusion: always
---

# Honest numbers

The `data-auditor` agent checks these rules at the end of the work. Write code and texts so it finds nothing.

1. **Every number a page or tool shows has a source.** It comes from the daily summary, from a file in `assets/data/`, or from a live source named in BRIEF.md section 3. No hand-written figures in page code, except texts the brief fixes (for example the three home steps or the body-scale depths 5, 12, 30, 50 and 100 cm). The expected numbers in BRIEF.md section 4 (22 of 35, 25 of 35, 9 weeks, AUC 0.65 and 0.56) are test targets. They never appear as constants in the UI or in tool texts. Pages read them from the summary.
2. **Assumptions are labeled where they appear.**
   - Pump flows whose `q_origen` starts with "supuesto": shown as assumed.
   - The 30 cm of a news report without depth (`approx_depth`): shown as approximate.
   - The priority score: "our own rule".
   - The body-scale depths: estimates.
   - "How it works" lists the known limits (BRIEF.md section 6).
3. **Certainty matches the measurement.** State the model's accuracy as the measured hit counts and the AUC, with the fixed verdict wording ("a bit better than chance" at AUC 0.65). Forecasts are worded as forecasts ("will hatch", "peak around") and never as facts. The water scheme tells where water gathers and how long it lasts. It does not give arrival times, and the app says so. Official dengue data stops at the district and is entered by hand each week. Say both.
4. **Two languages say the same thing.** A number or claim that appears in Spanish and English must agree in both.
5. **Never tune to fit.** The model constants are fixed by the brief. If a run does not reproduce an expected number, report `expected vs found` to the user and stop. Do not change a constant, a threshold or a test tolerance to make a number come out.
