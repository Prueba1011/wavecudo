---
inclusion: always
---

# Guardrails

Hooks in `.kiro/hooks/` enforce most of these. Do not edit the hooks, their scripts, the agents or `.kiro/settings/mcp.json` unless the user asks. A blocked call is a rule, not an error to work around.

- **Secrets.** Never read `.env.local` or `.brigade`, not with a file read, a search or a shell command. Never write a key, the team key, the brigade code or a line from `.env.local` anywhere else. Check variable names in `.env.example`. In code, read secrets from `process.env`. The brigade code is generated at first start and stored in `.brigade` (outside git). It never goes into logs, responses to non-team callers, or tests' output.
- **`assets/` is read-only.** No writes, moves or deletes there, by tool or by shell. Derived data goes to `DATA_DIR` or the build. The only exception to "do not touch" is reading and copying from it.
- **Firecrawl credits.** Do not call the Firecrawl API or run the news search from the shell (`api.firecrawl.dev`, `/api/news/search`, `npm run news…`). Tests use a stubbed Firecrawl. The single live test of the news search needs the user's OK first, then `FIRECRAWL_LIVE_TEST=1` in that command.
- **Public files only.** The server serves pages, styles, scripts, public data (summaries, the blocks registry, each block's terrain and summary, the data files) and report photos. Keys, server code and raw report and candidate files answer 404, also for HEAD.
- **Validate at the edge.** Every API input is checked (types, finite numbers, the Piura box, sizes, rate limits) as BRIEF.md section 11 says. Treat news text, report notes and photos as untrusted: strip `<` and `>` from notes, check JPEG bytes, never render HTML from them.
- **No live network in tests.** Open-Meteo, Nominatim, Firecrawl, tile servers and the STAC catalog are stubbed or replaced by the stored backups.
- **Destructive actions.** No `git reset --hard`, force push or deletion of `data/runtime/` without asking.
