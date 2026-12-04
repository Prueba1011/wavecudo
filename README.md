# Wavecudo

Early-warning web app for dengue in Piura, Peru. Heavy rain floods the streets (the first wave). The standing water breeds *Aedes aegypti* mosquitoes, and about a month later dengue cases rise (the second wave). Wavecudo computes the water street by street from rain and terrain, turns it into mosquitoes with a temperature-driven model, and summarizes it per zone of about 520 m. Residents read what is coming and what to do, and correct the map from their phones.

Live: https://wavecudo.botsperu.com

The build is split into six specs in `.kiro/specs/`, with the project rules in `.kiro/steering/`, the hooks in `.kiro/hooks/` and the review agents in `.kiro/agents/`.

## What is built

- Spec 1 (model and calculation): the shared model in `src/model/`, the `calc` command and the behavior tests.
- Spec 2 (server and resident pages): the Next.js server, the reports API, the scheduler, and the pages Home, My zone, Report and How it works.
- Spec 3 (health team and brigade): the Health team page (five figures, ranked priorities, route builder, "did we get it right?", what the server found) and the Brigade page.
- Spec 4 (3D map): /map3d, with the water computed in the browser on the GPU (WebGPU) or on the CPU, the mosquito chain on top, a timeline, layers and the satellite radar.
- Spec 5 (MCP server and AI agents page): six read-only MCP tools over stdio and Streamable HTTP, and /agents, a live client of them.
- Spec 6 (news search and city blocks): the daily news search with Firecrawl and the team's review, and other parts of the city that anyone can ask for.

## The 3D map
- /map3d runs the water for the whole weather record in your browser: 92 past days and 16 forecast days (Now), or 15 January to 30 June 2023 (the check against the 2023 floods). It uses WebGPU when the browser has it and a Web Worker on the CPU otherwise. The side panel says which one ran and for how long.
- ?engine=cpu forces the CPU engine. ?day=YYYY-MM-DD opens that day. ?test runs both engines and compares them: the largest end-of-day depth difference (the limit is 2 mm), the zones whose level differs, the hit counts of each engine and the worst daily balance error (the limit is 0.1 %).
- The GPU browser scenario (e2e/map3d-gpu.spec.ts) runs only with E2E_GPU=1, in a browser with a real GPU. The software WebGPU of the test browser needs about 25 minutes for it.
- The satellite radar layer reads the Copernicus Global Flood Monitoring catalog (https://stac.eodc.eu/api/v1) from the browser, with geotiff.js. The flood files are Zstandard-compressed GeoTIFFs in the EQUI7 azimuthal equidistant projection, so the page uses zstd and proj4 to read them. When the catalog or a file cannot be read, the layer says so and the rest of the page works.

## MCP server for AI assistants

Wavecudo is also a read-only MCP server, so an AI assistant can ask the same questions the health team asks. It has six tools, and each one takes `area` (block id, default `b0_0`) and `idioma` (`es` by default, or `en`):

| Tool | What it answers |
|---|---|
| `zone_forecast` | One zone by code (`C4`), by point (`lat`, `lon`) or by place name: water, mosquito level for the next 2 weeks, priority rank, reasons and action |
| `weekly_priorities` | The zones to attend first (`limit` 1 to 20, `district`) |
| `places_at_risk` | Schools, health centers, universities and markets with water or mosquitoes nearby (`type`, `zone`, `limit` 1 to 50) |
| `recent_reports` | Reports with their status (`zone`, `days` 1 to 30, `type`) |
| `model_accuracy` | Hit counts, AUC, the 2023 check, where the model fails |
| `sources` | Where each piece of data comes from and its license |

Forecast answers always carry the date and a sentence with the model's hit counts. The tools read only the daily summary.

**Over stdio** (Kiro, Cursor or any MCP client). Run `npm run build` once, then add this to the assistant's MCP settings, with the real path of your folder:

```json
{ "mcpServers": { "wavecudo": { "command": "node", "args": ["/path/to/wavecudo/dist/mcp/stdio.js"] } } }
```

- Kiro: `.kiro/settings/mcp.json` already has a `wavecudo` entry that runs `npm run --silent mcp`.
- Cursor: `.cursor/mcp.json`.

The entry reads the summary from `DATA_DIR`, or from `data/runtime/` of the project folder when `DATA_DIR` is not set, so the web server does not need to run. In the Docker image the file is `/app/dist/mcp/stdio.js` and `DATA_DIR` is `/data`: `docker compose exec -T wavecudo node dist/mcp/stdio.js`.

**Over HTTP** (remote connectors). Streamable HTTP, stateless, JSON responses, at `POST /api/agents` and `POST /mcp`. A sample call:

```
curl -s https://your-host/api/agents -H "content-type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"weekly_priorities","arguments":{"limit":3,"idioma":"en"}}}'
```

At most 120 requests per address every 10 minutes. The page `/agents` is a live client of this endpoint, with a "Try" panel.

## Other parts of the city

The city is calculated in blocks of 135 × 135 cells of 30 m (about 4.2 × 4.1 km, 64 zones), cut from the same terrain mosaic and aligned with the main block, so they tile edge to edge. A block is named by its offset in blocks east and south of the main one: `b0_0` is downtown Piura, `b1_0` the block to its east, `b0_-1` the one to its north.

- On Home, "Another part of the city" zooms the map out. A tap outside the modeled area marks that block and offers "Ask for this area" (`POST /api/areas` with `lat` and `lon`). Its terrain is cut at once, so the 3D map can show it right away, and the server names it from its center with Nominatim.
- With `MODEL_REQUESTED_AREAS=true` the server models requested blocks after the main one and refreshes them once a day. By hand: `npm run calc -- --area b1_0`.
- Pages take `?area=b1_0` and remember the choice. While a block has no summary, they show the main block.
- Limits: at most 20 blocks waiting and 5 requests per address every 10 minutes. Each block is calculated on its own (water leaving a block does not enter its neighbor), and the 2023 replay covers the main block only.
- The crop needs the mosaic `S06W081_FABDEM.tif` (19.6 MB) in `assets/dem/` or the data folder; the server downloads it into the data folder on the first start when it is missing.

## News search

With `FIRECRAWL_API_KEY` set, the server searches the news once per Lima day at the first check at or after 7:00, and on demand from the Health team page ("What the server found" › News). Each run makes three searches, keeps new articles that name Piura, Castilla or Veintiséis de Octubre and water, reads at most 4 of them with Firecrawl's JSON extraction, locates each place with Nominatim and adds warning marks. Nothing reaches the model until the team approves it; an approved place becomes a report of origin `noticia`.

- Credits: counted after each call and kept per month in the data folder; a run stops at `FIRECRAWL_MONTHLY_CAP` (default 900). One run spends up to about 26 credits.
- Without a key the search stays off and the team page says so.
- The tests use local stubs of Firecrawl and Nominatim (`FIRECRAWL_API_URL`, `NOMINATIM_URL`), so they spend no credits.

## Requirements

- Node.js 22 or later (developed on 24).
- On a network that inspects HTTPS, Node needs the system certificates. The npm scripts set `NODE_OPTIONS=--use-system-ca` for you. For a command you type yourself, set it in the shell first.

## Run locally

```
npm install
cp .env.example .env.local     # then fill in what you need; every variable is listed in .env.example
npm run dev                    # http://localhost:3000, with the scheduler and a first calculation if there is no summary yet
```

The first calculation takes about a minute (the 2023 replay is computed once on top of that). Until the summary exists the pages say "we are calculating for the first time".

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Builds the calculation worker (`dist/calc-worker.mjs`) and the app |
| `npm start` | Runs the built app |
| `npm run calc` | One calculation now. `-- --2023` redoes the 2023 replay first |
| `npm test` | The behavior tests: the calculation, the HTTP routes and the scheduler |
| `npm run test:e2e` | The browser scenarios (Playwright, phone and desktop sizes). Run `npx playwright install chromium` once |

The calculation output goes to the data folder (`DATA_DIR`, default `data/runtime/`), never to `assets/`: `summary-b0_0.json` (the daily summary every page reads), `replay-2023.json`, `weather-now.json`, `reports.jsonl` (created from the 35 news reports the first time), `photos/` and `.brigade` (the brigade code, made on the first start).

Tests pin the clock and the network with `WAVECUDO_TODAY=2026-12-03` and `WAVECUDO_OFFLINE=1`, so the stored weather of 3 December 2026 applies. The first test run makes the baseline calculation and keeps it in `.cache/` until the model or the data changes.

## The team and the brigade code

`TEAM_KEY` (in `.env.local`) unlocks the "team only" calls, such as `POST /api/recalculate`, which the server answers only to a caller that sends the key in the `x-team-key` header or that comes from the server machine itself. The brigade code is 8 random characters in `DATA_DIR/.brigade`. A brigade report carries it, and without it the report is stored as a resident report.

## Deploy on a VPS

```
docker compose up --build -d
```

- The image is `Dockerfile` (Node 22, multi-stage). `docker-compose.yml` mounts the volume `wavecudo-data` at `/data`, which is `DATA_DIR`. Keep that volume: it holds the reports, the photos, the summaries and the brigade code.
- Phones need HTTPS for the camera and the GPS. Put a reverse proxy with a certificate in front of port 3000 (Caddy, nginx or Traefik), let it send `x-forwarded-for`, and set `TRUST_PROXY=true`. Without that the limit of 40 reports per address and the "team only" check cannot tell visitors apart.
- Set `TEAM_KEY` (and `FIRECRAWL_API_KEY` for the news search) in the environment or in a `.env` file next to the compose file. Never commit them.
- The terrain mosaic (19.6 MB) is not in the image. The server downloads it into `/data` on the first start when it is not in `assets/dem/`.

## Settings

Every variable the code reads is listed in `.env.example`. `.env.local` stays out of git.

## Licenses

Code: MIT (`LICENSE`). Data: see `DATA-LICENSES.md`. The FABDEM terrain is CC BY-NC-SA 4.0, so uses of the app that rely on it are non-commercial.
