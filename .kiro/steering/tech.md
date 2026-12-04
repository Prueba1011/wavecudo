---
inclusion: always
---

# Wavecudo: technology

Source: BRIEF.md sections 11, 13, 14, 17.

## Stack

- **Next.js** (App Router, current stable) with **TypeScript** (strict) on **Node.js 22**. One repository, one server. The development machine runs Node 24, so the code must run on both. `--use-system-ca` needs a recent 22.x, so check it works before relying on it.
- Pages render their frame on the server. Maps, charts and the report flow are client components. Leaflet, three.js and the WebGPU engine load with `next/dynamic(..., { ssr: false })`.
- Pinned versions from the brief: Leaflet 1.9.4, three.js 0.170.0, geotiff.js 2.1.3, Tabler icons webfont 3.19.0. Fonts through `next/font`: Fraunces, IBM Plex Mono, Inter Tight, Anton.
- MCP: the official `@modelcontextprotocol/sdk`. Tests: Vitest for behavior tests, fast-check for property tests, Playwright for browser scenarios. These three are choices of ours, not the brief's. Check library APIs with the context7 MCP server before using them, because versions move.
- Add a dependency only when a spec task needs it. Use `cross-env` so `NODE_OPTIONS=--use-system-ca` works from npm scripts on Windows and Linux.

## Commands (BRIEF.md section 13)

`npm run dev`, `build`, `start`, `test` (fast behavior tests), `test:e2e` (Playwright, phone and desktop), `calc` (one calculation now; `-- --area <id>` for a block; `-- --2023` to redo the replay), `mcp` (stdio MCP server). Each spec adds the scripts it needs.

## Environment

`.env.local` holds real values and stays out of git. `.env.example` lists the names: `FIRECRAWL_API_KEY`, `FIRECRAWL_MONTHLY_CAP`, `TEAM_KEY`, `DATA_DIR`, `MODEL_REQUESTED_AREAS`. Every variable the code reads must be listed in `.env.example`. Code reads secrets only from `process.env`.

## Storage and data

- Runtime data lives in `DATA_DIR` (default `data/runtime/`): reports, photos, news candidates, credits, blocks, summaries. It is a persistent volume in production.
- `assets/` is read-only: sourced data and the terrain mosaic. Derived data goes to `DATA_DIR`.
- JSON and JSONL files, written atomically (write a temp file in the same folder, then rename).
- Every response sends `Cache-Control: no-cache`.
- Dates are `YYYY-MM-DD`. "Today" is the Lima date (UTC−5). Epidemiological weeks run Sunday to Saturday; week 1 of 2026 starts on 4 January 2026.

## Server

`src/instrumentation.ts` starts the scheduler once per server process. The calculation runs in a worker thread so the server keeps answering. One calculation at a time, guarded by a lock file in `DATA_DIR`. Route handlers sit under `src/app/api/` with `export const runtime = "nodejs"`.

## Deployment

A VPS. `output: "standalone"`, a multi-stage `Dockerfile` (Node 22), a `docker compose` file, and a volume at `DATA_DIR`. HTTPS is required because phones need it for the camera and GPS.
