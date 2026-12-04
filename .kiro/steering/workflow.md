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

Work one spec at a time and one task at a time. Mark a task done only after its check passes. At the end of a spec, stop and report to the user: what works, what the checks showed, what is open. Do not start the next spec until the user says so.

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
