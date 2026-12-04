# Wavecudo

![Wavecudo: see the second wave coming. The 3D map of Piura with the storm water in blue and the mosquitoes in fuchsia, and a zone alert on a phone](docs/images/cover.png)

Early-warning web app for dengue in Piura, Peru. Heavy rain floods the streets (the first wave). The standing water breeds *Aedes aegypti* mosquitoes, and about a month later dengue cases rise (the second wave). Wavecudo computes the water street by street from rain and terrain, turns it into mosquitoes with a temperature-driven model, and summarizes it per zone of about 520 m. Residents read what is coming and what to do, and correct the map from their phones.

**Try it:** [wavecudo.botsperu.com](https://wavecudo.botsperu.com) (add `?lang=en` for English). Built in Kiro: see [Built with Kiro](#built-with-kiro).

## The two waves

![The water comes first, the mosquitoes weeks later: the storm water, the mosquito peak and the first cases on one time axis, and the chain from rain to action](docs/images/two-waves.png)

Every page reads one daily summary that the server computes on its own: on each new Lima day, every 6 hours, and 2 minutes after the last new report. The chain is the same on the server and in the browser: rain, water on the terrain, mosquitoes, zones.

## A Frankenstein of methods

![Twelve methods from worlds that never meet: a virtual-pipes flood solver, a mass balance, terrain analysis, thermal performance curves, mosquito cohorts, relative R0 and incubation, risk percentiles, report insertion, forecast verification, a WebGPU compute shader, radar reprojection, and news extraction with MCP](docs/images/frankenstein.png)

None of these methods warns a city by itself. A flood solver knows where water pools but not what lives in it. Thermal biology knows how fast eggs hatch but not where the water is. Epidemiology knows when cases follow, but only once someone counts the mosquitoes. The radar misses the water between houses, and the news is late and vague. Stitched together, they give each zone a dated warning weeks before the cases.

| World | Method or technology | In Wavecudo |
|---|---|---|
| Hydrology | Virtual-pipes relaxation: 4-neighbor flows, 384 substeps a day, mirrored edges; infiltration, FAO-56 reference evapotranspiration, pump and river sinks | `src/model/water.ts` |
| Numerical analysis | Cumulative mass balance in Float64, Float32 state with flows from terrain and water differences | `src/model/water.ts` |
| Terrain analysis | 3 × 3 smoothing, 4-neighbor flood fill for the river, pixel-exact tiling of the terrain tile | `src/model/terrain.ts`, `src/server/areas/` |
| Thermal biology | Brière and quadratic thermal performance curves for 8 *Aedes aegypti* traits (Mordecai et al. 2017) | `src/model/mosquito.ts` |
| Population dynamics | Daily cohorts per cell with development rate, survival and smoothstep emergence | `src/model/mosquito.ts` |
| Epidemiology | Relative R0, extrinsic incubation 1/PDR, human incubation of 5.9 days (Chan and Johansson 2012), epidemiological weeks | `src/model/mosquito.ts`, `src/model/calendar.ts` |
| Risk statistics | 95th-percentile risk normalization, 98th-percentile zone depth, exposure buffers, a log-scaled priority score | `src/model/analysis.ts`, `src/model/zones.ts`, `src/model/exposure.ts` |
| Citizen science | Direct insertion of reports with 80, 60, 40 and 20 % persistence, confirmation within 200 m and one day | `src/model/corrections.ts` |
| Forecast verification | Hits, false alarms and misses, ROC AUC against 3,000 Park–Miller random cells, the 2023 hindcast | `src/model/measure.ts`, `src/model/replay2023.ts` |
| GPU computing | WebGPU and a WGSL compute shader with the CPU's operation order, a Web Worker fallback, three.js | `src/gpu/`, `src/ui/map3d/` |
| Remote sensing | Sentinel-1 SAR flood maps from Zstandard GeoTIFFs, reprojected from EQUI7 with proj4 | the radar layer of `/map3d` |
| Language AI | LLM JSON extraction from news, geocoding with abbreviation expansion, a quote-literalness rule, warning marks | `src/server/news/` |
| AI protocols | MCP over JSON-RPC 2.0, on stdio and Streamable HTTP | `src/mcp/` |
| Web platform | Offline report queue, camera and GPS, BroadcastChannel between pages, calculation in a worker thread | the Report page, `src/server/` |
| Information design | Risograph print: two inks, halftone dots, slight misregistration, multiply blending | `src/ui/` |

## For residents

![For residents: the city alert on a phone, the depth of the water measured against the body, and the pin on the map](docs/images/residents.png)

- **Home** (`/`): the city's alert, the two waves on one chart, and a map where you find your zone by address, GPS or a tap.
- **My zone** (`/zone?z=C4`): the zone's level, the expected mosquito peak, what to do and by when, the places with many people nearby, and the reports around it.
- **Report** (`/report`): water in the street (photo and a body-scale depth), containers with water, or "it dried up". Reports wait in a queue without signal and correct the map at the end of their day.
- **How it works** (`/how-it-works`): the chain, what corrects it, how often it is right, what runs by itself, the known limits and a glossary.

## For the health team and the brigades

![The health team page with five headline figures and the ranked zones with reasons and actions, and the brigade route on a phone](docs/images/health-team.png)

- **Health team** (`/team`): five headline figures, the zones ranked with their reasons and one action each, a route builder that makes a brigade link, "Did we get it right?" and "What the server found".
- **Brigade** (`/brigade`): the stops of a route on a phone, three questions per stop, and reports that count as confirmed.

## It gets sharper with every report

![It gets sharper with every report: 9 weeks of warning on the 2023 replay, 22 then 25 of 35 news reports, and the reports that fill what the model cannot see yet](docs/images/proof.png)

The app checks itself against what really happened and prints the result next to its forecasts (`model_accuracy` returns the same numbers):

- **2023, rain alone:** replaying Cyclone Yaku with no reports and no pumps, the alert comes in week 11, 9 weeks before the real dengue peak in week 20, and the model's own peak lands one week before the real one.
- **2026, learning from people:** on the first 35 flooded places reported by the news (26 November to 2 December 2026), the model matches 22 on terrain and rain alone (63 %) and 25 once it learns from the reports that came before each day (71 %).
- **Before any report:** on terrain and rain alone, it ranks the 23 low points that authorities list (at approximate locations) above random streets in 65 % of comparisons (AUC 0.65), the starting line the reports build on.

35 reports are only the first week of evidence. Residents report from their phones, brigades send confirmed reports from every stop, and the daily news search adds the places the team approves. Each new report corrects the map that same day and joins the places the model is graded on in the next calculation, two minutes later. "How it works" names what the model cannot see yet (short floods downtown below the 30 m terrain, pumps with partly assumed flows, water between houses that radar misses), which is where those reports matter most.

## The 3D map

![The 3D map computes the whole season on the graphics card: 2.5 s on the GPU against 18.2 s on the CPU, and 0.027 mm of largest difference between them](docs/images/map-3d.png)

- /map3d runs the water for the whole weather record in your browser: 92 past days and 16 forecast days (Now), or 15 January to 30 June 2023 (the check against the 2023 floods). It uses WebGPU when the browser has it and a Web Worker on the CPU otherwise. The side panel says which one ran and for how long.
- ?engine=cpu forces the CPU engine. ?day=YYYY-MM-DD opens that day. ?test runs both engines and compares them: the largest end-of-day depth difference (the limit is 2 mm), the zones whose level differs, the hit counts of each engine and the worst daily balance error (the limit is 0.1 %).
- Measured on 4 December 2026 with `?test` on a hardware WebGPU adapter: largest end-of-day depth difference 0.027 mm, 0 zones with another level, hits 22 and 25 of 35 on both engines, worst daily balance 0.0003 % on the GPU against 0.0002 % on the CPU, and run times of 2.5 s on the GPU against 18.2 s on the CPU.
- The GPU browser scenario (e2e/map3d-gpu.spec.ts) runs only with E2E_GPU=1, in a browser with a real GPU. The software WebGPU of the test browser needs about 25 minutes for it.
- The satellite radar layer reads the Copernicus Global Flood Monitoring catalog (https://stac.eodc.eu/api/v1) from the browser, with geotiff.js. The flood files are Zstandard-compressed GeoTIFFs in the EQUI7 azimuthal equidistant projection, so the page uses zstd and proj4 to read them. When the catalog or a file cannot be read, the layer says so and the rest of the page works.

## MCP server for AI assistants

![AI agents ask the same questions as the team: the /agents page answering from live tool calls, and Kiro calling weekly_priorities through the wavecudo MCP server](docs/images/ai-agents.png)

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

## Built with Kiro

![Kiro was the lab where the parts came to life: 9 steering files, 6 specs, 28 correctness properties, a bugfix spec, 8 hooks, 3 custom agents and 3 MCP servers](docs/images/built-with-kiro.png)

Wavecudo was built in the Kiro IDE. Everything Kiro worked from is in [`.kiro/`](.kiro/), and all of it is switched on.

### Steering: the rules of the lab

[`.kiro/steering/`](.kiro/steering/) holds nine files.

| File | Loads | What it settles |
|---|---|---|
| [`product.md`](.kiro/steering/product.md) | always | What Wavecudo is, who uses it, and the two languages |
| [`tech.md`](.kiro/steering/tech.md) | always | Next.js, TypeScript and Node 22, pinned library versions, storage, the server and the deploy |
| [`structure.md`](.kiro/steering/structure.md) | always | Folders and names that the hooks and the agents rely on |
| [`workflow.md`](.kiro/steering/workflow.md) | always | One spec at a time, one task at a time, bugs through a bugfix spec, properties as fast-check tests, and when to call each review agent |
| [`guardrails.md`](.kiro/steering/guardrails.md) | always | Secrets, read-only source data, the paid news search, public files, input checks |
| [`honest-numbers.md`](.kiro/steering/honest-numbers.md) | always | Every number needs a source, assumptions are labeled, forecasts read as forecasts, and nothing is tuned to fit |
| [`model-rules.md`](.kiro/steering/model-rules.md) | `src/model/**`, `src/gpu/**`, `scripts/**`, `tests/model/**` | The invariants of the water scheme, the mass balance and the mosquito cohorts |
| [`testing.md`](.kiro/steering/testing.md) | `tests/**`, `e2e/**` | Behavior tests through public interfaces, a pinned clock, no live network |
| [`ui-design.md`](.kiro/steering/ui-design.md) | `src/app/**`, `src/ui/**` | The atlas, risograph and night looks, phone first, thumb-reach buttons |

When something is unclear, Kiro stops and asks instead of inventing a number, and any default it had to take is kept in the spec's open questions for review.

### Specs: from requirements to tested code

Six feature specs, built in order, each with `requirements.md` (EARS criteria), `design.md` and `tasks.md`. Each spec keeps its open questions and ends with a hand-over: run the tests, commit, report what works and wait for review.

| Spec | Requirements | Criteria | Properties | Tasks done |
|---|---|---|---|---|
| [`01-model-and-calculation`](.kiro/specs/01-model-and-calculation/) | 17 | 75 | | 14 of 14 |
| [`02-server-and-resident-pages`](.kiro/specs/02-server-and-resident-pages/) | 12 | 78 | | 13 of 13 |
| [`03-health-team-and-brigade`](.kiro/specs/03-health-team-and-brigade/) | 12 | 53 | | 11 of 11 |
| [`04-3d-map-webgpu`](.kiro/specs/04-3d-map-webgpu/) | 11 | 47 | 5 | 19 of 19 |
| [`05-mcp-and-agents-page`](.kiro/specs/05-mcp-and-agents-page/) | 7 | 46 | 10 | 18 of 18 |
| [`06-news-search-and-city-blocks`](.kiro/specs/06-news-search-and-city-blocks/) | 13 | 65 | 13 | 24 of 24 |
| **Total** | **72** | **364** | **28** | **99 of 99** |

Tasks cite the clauses they cover (`_Requirements: 3.1 to 3.6_`), and each numbered property has its own test task whose name starts with the property number. Some examples:

- the GPU engine gives the CPU result within 2 mm, with the same zone levels and the same hits;
- every MCP forecast answer carries the summary's date and the measured hits;
- city blocks tile the city with no gap and no overlap;
- a news run reads each article at most once and never passes the monthly credit cap;
- an approved news place becomes exactly one report, and undo always returns it to pending.

### Bugfix spec

[`bugfix-cohort-order`](.kiro/specs/bugfix-cohort-order/bugfix.md): on the day a puddle dried, its mosquitoes still emerged, so the 2023 warning came one week early. The spec keeps the current, expected and unchanged behavior side by side, names the cause (the cohort steps could be read in two orders) and the fix (the dry check comes first), and turns two tracked failures back into normal tests.

### Hooks: guards and checks

[`.kiro/hooks/`](.kiro/hooks/) holds eight hooks, all enabled. Their scripts are in [`.kiro/hooks/scripts/`](.kiro/hooks/scripts/).

| Hook | When | What it does |
|---|---|---|
| Secret guard (reads) | before any tool call | Blocks reads of `.env.local` and `.brigade`, so keys and the brigade code stay out of the chat |
| Secret guard (writes) | before writes and shell commands | Blocks a key, the team key, the brigade code or a line of `.env.local` written anywhere else |
| Data guard | before writes and shell commands | Keeps the sourced data in `assets/` read-only |
| Credit guard | before shell commands | Blocks live calls to the paid news search; the one live test needs a person's OK |
| Behavior tests | a file in `src/` is saved | Runs `npm test`, skips when nothing changed, and hands a third failure in a row to a person |
| Expected numbers | a file in `src/model/` is saved | An agent runs one calculation and reports each expected number as expected versus found |
| Two languages | a page or UI file is saved | An agent lists interface text that exists in only one language |
| Browser scenarios | the agent ends a turn | Runs the Playwright scenarios at phone and desktop sizes when the code changed |

### Custom agents

| Agent | Tools | Job |
|---|---|---|
| [`data-auditor`](.kiro/agents/data-auditor.md) | read only, no secrets | Checks that every number has a source, assumptions are labeled and the certainty matches the measurement |
| [`health-official`](.kiro/agents/health-official.md) | Playwright browser only | Plans a fumigation route at a desktop and reports whether the reasons made sense |
| [`phone-visitor`](.kiro/agents/phone-visitor.md) | Playwright browser only | Uses the app as a resident on a 375 × 812 screen and reports where it got stuck |

None of them can write files or run shell commands.

### MCP servers

[`.kiro/settings/mcp.json`](.kiro/settings/mcp.json) connects three servers: `playwright` for the browser agents, `context7` to check library APIs before using them, and `wavecudo`, the app's own MCP server, so Kiro can call `weekly_priorities` or `model_accuracy` and get the same answers the health team reads.

### Tests

162 behavior tests with Vitest (the `calc` command, the HTTP routes and the MCP tools, property tests with fast-check included) and about 115 browser scenarios with Playwright at phone and desktop sizes. Every live service is stubbed, the clock is pinned, and the expected numbers are asserted with their own tolerances.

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
