---
inclusion: always
---

# Workflow

## Order of work

Six specs in `.kiro/specs/`, built in this order. Each step leaves a complete, working app (BRIEF.md section 15).

1. `01-model-and-calculation`
2. `02-server-and-resident-pages`
3. `03-health-team-and-brigade`
4. `04-3d-map-webgpu`
5. `05-mcp-and-agents-page`
6. `06-news-search-and-city-blocks`

Work one spec at a time and one task at a time. Mark a task done only after its check passes. At the end of a spec, run `npm test` and `npm run test:e2e` once, commit, report briefly what works and what is open, and continue with the next spec. Stop and ask the user when an expected number from the brief fails, or when a test still fails after two attempts to fix it.

At the end of each spec every task in its `tasks.md` is checked. A task left undone stays unchecked with a line under it that starts with "Not done:" and gives the reason, and the spec's report lists it.

## Bugs

When a real bug shows up in code that an earlier task already finished (a wrong number, a broken page, a failing test that used to pass), fix it through a Bugfix spec in `.kiro/specs/bugfix-<short-name>/bugfix.md`: what happened, the cause, the fix, and the test that now covers it, written as `WHEN [condition] THEN the system SHALL CONTINUE TO [existing behavior]` for the behavior that must stay. Then fix it, run the test, and commit the bugfix spec with the fix.

## Property tests

Specs 5 and 6 list numbered correctness properties in their `design.md`, each with the requirements it validates, and one property-test task per property in their `tasks.md`. Write each one as a fast-check test against the public interfaces, with its property number at the start of the test name.

## Checks that exist from the start

- `npm test` for the fast behavior tests, `npm run test:e2e` for the browser scenarios, `npm run calc` for the model.
- The hooks `behavior-tests`, `expected-numbers`, `two-languages` and `browser-scenarios` run the behavior tests, the expected numbers, the two-languages check and the browser scenarios when their files change. While fixing a test, run only that test, in one size, against one running `next dev` server; run the full suites at the end of each spec.
- After the pages show real numbers, the review agents help:
  - `phone-visitor` (a resident at 375 × 812) after specs 2 and 3.
  - `health-official` (desktop 1366 × 900) after spec 3.
  - `data-auditor` after spec 2, and again at the end of specs 4, 5 and 6.
  - Give each one a single task. Fix what it finds or put it in front of the user.

## Git (BRIEF.md section 16)

- Local repository in this folder, branch `main`, no remote. Identity in the repository's local config: `user.name` "Cindel Vega", `user.email` "111783841+Prueba1011@users.noreply.github.com". Never set it globally.
- One logical change per commit. English, imperative subject ("Add the report flow"), a body only when it says what changed and why. Only the subject and body, no trailers, no co-author lines. Cindel Vega is the sole author.
- Never stage `.env.local`, `.brigade`, `data/runtime/` or the terrain mosaic. Check `git status` before each commit.
- MIT license for the code. Data licenses go in `DATA-LICENSES.md`.

## Style of the work

- Follow the existing code. Add no feature the specs do not list. Prefer a small, clear module over a clever one.
- Keep `.env.example` and `README.md` in step with the code.
- When a task needs a decision the brief does not make, list it in the spec's "Open questions", pick the default written there, and tell the user at the end of the spec.
- The shell is PowerShell on Windows. Chain commands with `;`, not `&&`. Quote paths: the workspace path contains spaces.
