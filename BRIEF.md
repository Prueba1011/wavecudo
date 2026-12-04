# WAVECUDO: build brief

I'm building this project for the Frankenstein category of a hackathon: an app stitched together from technologies that rarely meet. Wavecudo joins a flood simulation running on the graphics card, a mosquito biology model from an epidemiology paper, live weather forecasts, citizen reports from phones, news read by an AI scraper, and an MCP server for AI assistants. Together they warn a city about dengue weeks before the cases arrive.

Wavecudo is an early-warning web app for Piura, Peru. Heavy rain floods the streets (the first wave); the standing water breeds *Aedes aegypti* mosquitoes, and about a month later dengue cases rise (the second wave). The app shows each neighborhood where the water is, when the mosquitoes will hatch and what to do before the cases come. The health team gets a ranked list of zones to fumigate and a route for its brigades.

Build the app described here in one pass. Treat this document as the specification.

## 1. The concept

**The idea.** Water between houses is invisible to satellites, and dengue statistics arrive weeks late and only per district. Wavecudo computes the water street by street from rain and terrain, lets residents correct it from their phones, turns the water into mosquitoes with temperature-driven biology, and summarizes it per zone of about 520 m. The two waves share one time axis everywhere in the app: blue for water, fuchsia for mosquitoes.

**The name.** Wave + *zancudo* (Peruvian Spanish for mosquito). The logo writes WAVE in blue and CUDO in fuchsia.

**What success looks like.** A resident opens the app, finds their zone and reads in one line whether mosquitoes are coming and what to do. A health official sees which zones to attend first and why. A judge sees that every number has a source and an honest measure of how often the model is right.

**Language.** Code, comments, docs, tests and commit messages are in US English. The interface is bilingual: Spanish (Peru) is the original and English is for visitors and judges (section 6, "Language").

## 2. The place

**Area.** One block of the city, 135 × 135 cells of 30 m (cell 30.8 × 30.71 m): north −5.168056, south −5.205556, west −80.653889, east −80.616389, about 4.2 × 4.1 km. It covers central Piura and its west side (Ignacio Merino, El Chilcal, 31 de Enero), the Piura river and the west edge of Castilla. The block is divided into 64 zones of 17 × 17 cells, named A1 to H8 (letter = column from west, number = row from north; the last row and column are 16 cells).

**Districts.** Piura, Castilla and Veintiséis de Octubre.

**Now.** The server computes "today" in Lima time (UTC−5). The data around today: a storm on 26–27 November 2026 (the largest since 2017; Open-Meteo gives 108 mm, the press reports 117.6 mm measured), an extraordinary coastal El Niño announced until February 2027, and a dengue epidemic in the department (21,249 cases and 29 deaths by epidemiological week 46, weekly peak in week 45).

**The test case.** Cyclone Yaku in March and April 2023 flooded the same streets, and dengue peaked in epidemiological week 20 (14–20 May 2023). The app replays 2023 to show how many weeks ahead it would have warned.

**People.**
- **Resident**: finds their zone, reads the alert and what to do, reports water, containers or a dried puddle from the phone.
- **Health team** (DIRESA Piura and the municipality): ranked zones, the reasons, a brigade route, news to review, "did we get it right?".
- **Brigade**: walks a route of zones on a phone and reports at each stop; its reports count as confirmed.
- **Journalists and AI assistants**: read the same data through the MCP server.

## 3. Data

Everything in `assets/data/` is real and sourced; use it as is. Field names inside these files are in Spanish; map them to English names in the code.

| File | Content |
|---|---|
| `relieve-fabdem.json` | Terrain of the block: `norte, sur, oeste, este, columnas: 135, filas: 135, celda_m: [30.8, 30.71], z: [18225 floats]` in meters, rows north to south, columns west to east. FABDEM V1-2 (Copernicus GLO-30 with buildings and trees removed), CC BY-NC-SA 4.0. |
| `clima-ahora.json` | Backup of the live Open-Meteo forecast (`respuesta` = the API response: daily `precipitation_sum`, `temperature_2m_mean/max/min`, `et0_fao_evapotranspiration`, and hourly `precipitation`). The server refreshes it on every calculation. |
| `clima-piura-2023.json` | Open-Meteo historical weather for 15 Jan to 30 Jun 2023, same fields, for the 2023 replay. |
| `reports-seed.jsonl` | 35 reports taken from the news of 26 Nov to 2 Dec 2026: `id, tipo` (`charco` = water in the street, `recipientes` = containers with water, `seco` = dried up), `lat, lon, fecha, recibido, origen` (`noticia`), `fuente_url, nota, profundidad_cm, profundidad_aprox` (true when the article gave no depth and 30 cm was assumed). The first run copies it into the runtime reports file. |
| `lugares-concurridos.geojson` | 478 places where many people gather: schools (MINEDU ESCALE, with `alumnos`), health centers (SUSALUD RENIPRESS, `detalle` holds the category), universities and markets (OpenStreetMap). Properties `nombre, tipo` (`colegio, salud, universidad, mercado`), `detalle, alumnos`. Names come in capitals: show them in title case, keeping I.E., IE, UGEL, ESSALUD, MINSA, DIRESA, SARE and the Roman numerals II, III and IV in capitals. Strip leading school codes ("15317 …") from the zone's reference place name. |
| `bombeo-2026.json` | 8 drainage pumps: three SARE stations working since 1 January 2026, Las Azucenas since 1 November 2026, and four emergency pumps added 27–29 November. Fields `id, nombre, tipo, lat, lon, q_ls` (liters per second), `q_origen` (source, or text starting with "supuesto" when assumed), `desde`, optional `hasta` (empty in this file), `fuente` (a key into the file's `fuentes` map of URLs). |
| `cuencas-ciegas.geojson` | 23 "blind basins" (street low points that collect water) named by authorities, approximate locations. Used to measure the model. |
| `dengue-distritos-2026.geojson` | Ministry of Health (Minsa, CDC) dengue by district, week 46 2026: `distrito, casos_2026, tasa_100mil, muertes, casos_se46, casos_2025` and district outlines. Updated by hand each week. |
| `validacion-2023.json` | 2023 dengue cases by epidemiological week (department and the three districts), the peak (week 20) and 5 places the press reported flooded, with sources and English texts (`*_en`). |
| `validacion-ahora.json` | The same for 2026: weekly cases until week 46, the 26–27 November storm with 5 flooded places, and a context paragraph (`contexto`, `contexto_en`). |
| `inundacion-unosat-2023.geojson` | UNOSAT Sentinel-2 flood extent of 22 March and 1 April 2023, clipped to the block (flood and cloud polygons). |

**Terrain mosaic for other blocks.** `assets/dem/S06W081_FABDEM.tif` is the 1 × 1 degree FABDEM tile (latitude −6 to −5, longitude −81 to −80, 3600 × 3600 float32 pixels of one arc-second). The main block is the crop at pixel x 1246, y 605, size 135. It is 19.6 MB and stays out of git. The app reads it from `assets/dem/` when present, otherwise from the data folder, and when it is missing from both it downloads it into the data folder (`assets/` stays read-only) from `https://huggingface.co/datasets/pavelzaitsau/fabdem-v12/resolve/main/tiles/S10W090-N00W080_FABDEM_V1-2/S06W081_FABDEM_V1-2.tif`.

**Live sources** (open, except Firecrawl, which uses a key):
- Open-Meteo forecast: `https://api.open-meteo.com/v1/forecast?latitude=-5.195&longitude=-80.63&daily=precipitation_sum,temperature_2m_max,temperature_2m_min,temperature_2m_mean,et0_fao_evapotranspiration&hourly=precipitation&past_days=92&forecast_days=16&timezone=America%2FLima` (92 past days + 16 forecast days). CC BY 4.0.
- OpenStreetMap tiles `https://tile.openstreetmap.org/{z}/{x}/{y}.png` (© OpenStreetMap contributors).
- Esri World Dark Gray Base tiles for the 3D map's streets (Esri, HERE, Garmin, © OpenStreetMap contributors); they allow cross-origin use.
- Nominatim for address search, bounded to the block, at most one request per second, with a generic application name in the User-Agent.
- Firecrawl v2 for the news search (section 9), key `FIRECRAWL_API_KEY`.
- Copernicus Global Flood Monitoring (Sentinel-1 radar), STAC catalog `https://stac.eodc.eu/api/v1`, collection `GFM`, read with geotiff.js (a layer of the 3D map).

## 4. The model

One chain, the same in the browser and on the server: rain → water on the terrain → mosquitoes → zone summary. The server runs it on the CPU; the 3D map runs the water step on the GPU with WebGPU and must give the same result as the CPU.

**Terrain.** Smooth the FABDEM grid with a 3 × 3 mean (edge cells repeated at the border). River channel, found on the raw (unsmoothed) grid: a 4-neighbor flood fill from the lowest cell of the north row through cells at or below 23.5 m. Cells in the channel are "river" everywhere in the app: water there flows away, and mosquitoes breed elsewhere.

**Water.** A "pipes" relaxation scheme on the surface water + terrain. The simulation starts dry on the first day of the weather series (today − 92) and runs to the last forecast day; when today is missing from the series, the last date before it is used. Each day is 16 substeps per hour (384 per day); the rain of each hour is spread over its substeps (when the hourly series and the days differ in length, a day's rain is spread evenly as daily/24 per hour). Each substep, in this order:
1. Flows, all computed from the state at the start of the substep: every cell passes to each of its 4 neighbors 0.2 of the surface difference (water + terrain), clipped so a cell gives at most the water it has. Outside the grid the terrain is mirrored (outside = 2 × edge cell − the cell opposite it) with the same water depth, so water leaves where the terrain goes down outward.
2. Rain.
3. Losses: (infiltration 4 mm + the day's FAO-56 reference evaporation `et0_fao_evapotranspiration`) / 384 per substep on every cell, capped at the water it has.
4. Pumps (below).
5. River: water in river cells leaves with the river.

A puddle is end-of-day depth of 2 cm or more. For each day keep the end-of-day depth and the day's highest depth per cell (the highest starts from the depth at the start of the day). Water is "standing" when the end-of-day depth is 2 cm or more and the water that flowed out of the cell during the day is less than that depth; it is used in the 2023 replay and in the 3D map's timeline chart. This scheme tells where water gathers and how long it lasts (arrival times are outside its scope); say so in "How it works".

**Pumps.** Between `desde` and `hasta` (both inclusive; an empty `hasta` means still working), each pump's flow is split equally among its cell and its 8 neighbors, leaving out river cells. Each substep each of those cells loses at most its share (where pumps share a cell, their shares add up), `q_ls / 1000 × (86400 / 384) / cell area / number of cells` meters, limited to the water it has; an unused share stays unused. Pumped water leaves the model and is counted as "pumped". Pumps outside the block are ignored. Pumps are infrastructure, so they also run in the model-alone measurement run.

**Mass balance.** Track every liter: `rain + set − removed = on terrain + outflow + losses + pumped`, all cumulative from the start, where "set" and "removed" are the water added or taken by report corrections and "outflow" is the water leaving the grid edges plus the water removed by the river. The imbalance divided by the cumulative rain, checked at the end of every day, must stay below 0.1 % (the expected worst day is about 0.0002 %), and every depth stays at 0 or above.

**Reports correct the map.** Corrections are applied at the end of the report's day, after that day is simulated, to the report's cell and its 8 neighbors, leaving out river cells; the day's highest depth becomes the larger of the model's and the set value. A "water in the street" report sets those cells to the reported depth that day, and on the 4 following days guarantees at least 80, 60, 40 and 20 % of it (water the model already has above that stays). A "dried up" report sets those cells to 0 that day and removes the persistence minimums of those same cells on its next 4 days. An exact report on a day overrides persistence; where persistence from several reports overlaps, the larger minimum wins. Container reports leave the water as it is. Only reports with a precise location, inside the block and dated inside the simulated days correct the map; reports with an approximate location (a brigade whose GPS failed) count for priorities. Before applying a report, store what the model said in the report's own cell (highest depth of the day for a water report, end-of-day depth for a dried report) to measure the model.

**Mosquitoes** (*Aedes aegypti*, Mordecai et al. 2017, PLoS NTD 11(4): e0005568, supplementary text S2, table B). Temperature responses, with T the daily mean temperature: Brière `c·T·(T−T0)·√(Tm−T)` and quadratic `c·(T−T0)·(T−Tm)` (c negative as in the table), zero outside (T0, Tm):

| Trait | Meaning | Form | T0 | Tm | c |
|---|---|---|---|---|---|
| a | bites per day | Brière | 13.35 | 40.08 | 2.02e-4 |
| EFD | eggs per female per day | Brière | 14.58 | 34.61 | 8.56e-3 |
| pEA | egg-to-adult survival | quadratic | 13.56 | 38.29 | −5.99e-3 |
| MDR | egg-to-adult development rate (1/days) | Brière | 11.36 | 39.17 | 7.86e-5 |
| lf | adult lifespan (days) | quadratic | 9.16 | 37.73 | −1.48e-1 |
| b | infected mosquito infects a person | Brière | 17.05 | 35.83 | 8.49e-4 |
| c | mosquito gets infected when biting | Brière | 12.22 | 37.46 | 4.91e-4 |
| PDR | 1 / virus incubation in the mosquito | Brière | 10.68 | 45.90 | 6.65e-5 |

- Relative R0 from equation 1 of the paper, `R0 = (a²·b·c·e^(−μ/PDR)·EFD·pEA·MDR / μ³)^½` with μ = 1/lf; b, c and pEA are clamped to [0, 1], and R0 = 0 when lf ≤ 0 or PDR ≤ 0. Normalize it to its maximum over 10–40 °C in steps of 0.01 °C (the maximum falls at 29.0 °C; at 26 °C it is 0.73).
- Cohorts, per cell and day, in this order:
  1. If the end-of-day depth is below 2 cm, or the cell is river, all its cohorts die before anything emerges that day; the day ends there for that cell.
  2. Otherwise update each existing cohort: its progress advances MDR(T) and its remaining weight is multiplied by pEA(T)^MDR(T) (so a cohort keeps pEA of its weight over a full development at constant temperature). The cumulative emerged fraction follows a smoothstep `3x² − 2x³` with x running from 85 % to 115 % of development; on each day the cohort releases its remaining weight × (the day's increase of that fraction) / (1 − the fraction before the day), and it is removed at 115 %.
  3. Then add a new cohort with weight EFD(T) / max EFD (maximum over 10–40 °C in steps of 0.01 °C).
- Transmission risk per cell and day = emerging adults × relative R0(T). The 7-day risk is the sum over the last 7 days. It is normalized by the 95th percentile of its positive values on the days from today − 48 to the last forecast day, sampling every 7th cell (cell index 0, 7, 14…): the value at position floor(0.95 × N) of the sorted list, or 1 when there are none. Normalized values can exceed 1.
- Case delay = 2 days (from emergence to first bite) + 1/PDR(T) + 5.9 days (human incubation, Chan and Johansson 2012, PLoS ONE 7(11): e50972), rounded to whole days, where T is the mean temperature on the day of the city's highest 7-day risk in the analysis window (today − 48 days to the last forecast day; 1 March to 30 June in the 2023 replay). Expected cases start that many days after the city's mosquito peak from today on (expected with the stored weather backup `assets/data/clima-ahora.json`: peak 11 December + 16 days = 27 December, week 52). Flag the peak as "at the end of the forecast" when it falls on its last 2 days.
- Epidemiological weeks run Sunday to Saturday; week 1 of 2026 started on Sunday 4 January 2026.

**Levels.** For each zone and epidemiological week, add the daily risk of its cells over the simulated days of that week (weeks at the edges can be partial). The visible weeks are those whose first simulated day falls between today − 54 and the last forecast day (weeks 41 to 50 on 3 December 2026). Normalize by the highest zone-week among the visible weeks and round to 0.01. Level "alto" (high) at 0.5 or more, "medio" (medium) at 0.15 or more, "bajo" (low) above 0.02, otherwise "ninguno" (none). A zone's alert is its highest value over the current week and the next 2 (count weeks correctly across the new year); its mosquito peak is the day of its highest 7-day risk (sum over its cells) from today on.

**Per zone** (zones with at least one land cell). Hectares with water by day (cells with end-of-day depth of 2 cm or more); "deepest water" by day = from the day's highest depths of its N non-river cells sorted from shallow to deep, the value at position floor(0.98 × N) − 1, counting from 0 (one cell alone can be a hole in the terrain); "days in a row" = the current run of consecutive days up to today with end-of-day depth of 2 cm or more, taken at the same position among its cells' runs; mosquitoes by week; places with many people exposed from today to 14 days ahead (two places with the same name, ignoring case, within 150 m count once: the first in the file stays, with the larger of the two student counts; its people count stays its own); its reports, each with what the model said before knowing it; its pumps (active today or not, flow assumed or measured); its center and bounds; its district (the district polygon that contains its center); and a reference place: the place inside the zone with the most people, with leading codes stripped (names that are only digits count a tenth).

**Exposed places.** A place is exposed on a day when the day's highest depth is 10 cm or more in any non-river cell of the 5 × 5 cells around it (about 60 m), or when the normalized 7-day risk is 0.3 or more in any of the 7 × 7 cells around it (about 90 m). The mosquito test applies only from the first day in the analysis window on which the city's 7-day risk reaches 10 % of its maximum in that window. People per place: students when known (else 150); health centers 300, category II or III (read from `detalle`) 2,000; universities 3,000; markets 1,500.

**Priority** (our own rule; say so on the page). Score = 3 × min(M, 1.5) + min(A, 60) / 30 + log10(1 + people) / 2 + 0.3 × min(reports, 5) + 0.2 × min(containers, 10), where M is the zone's highest normalized mosquito value over the current week and the next 2, A is the zone's deepest water (cm, section "Per zone") from today to 7 days ahead, people is the sum over its exposed places, reports counts its water and container reports dated today − 3 or later, and containers sums the weights of containers reported in the last 7 days (bucket 1, tire 2, tank 3, other 1). Reports counted here include approximate-location ones. Sort by alert level (high, medium, low, none) and by score within each level, so every high zone ranks above every medium one.

Each zone gets its reasons and one suggested action, in Spanish and English, from the same numbers:
- Reasons, each when its threshold is met: mosquitoes (M ≥ 0.15, with the level and peak date), water today or this week (10 cm or more), days in a row with water (3 or more), exposed places (how many schools, universities or institutes, health centers, markets), recent reports, containers.
- Action, the first that applies: when M ≥ 0.15, "Remove breeding sites and fumigate before <date>; warn <places>" (example for C4 on 3 December 2026: "Remove breeding sites and fumigate before Dec 10; warn 4 schools, 2 universities or institutes and 1 market"), where the deadline is the zone's peak minus 3 days (today + 7 when the peak is missing), and the text says "fumigate now" when the deadline is today or earlier; when A ≥ 10 cm or 3 or more days in a row, "Drain or pump: standing water starts breeding mosquitoes in about 7 days"; when there are recent reports, "Verify the reports"; otherwise "Monitor".

**Report status**, checked in this order, the first that applies:
- *In doubt*: a puddle report with a "dried up" report within 200 m dated the same day or later.
- *Expired*: a puddle report older than 3 days or a container report older than 7 days ("no longer shows today"). This applies to brigade reports too. Dried reports stay current.
- *Confirmed*: from a brigade, or another report within 200 m and ±1 day says the same (water, meaning puddle or containers, against dried).
- *Not verified*: the rest; water reports show "expires in N days"; dried reports show the status alone.

**Measuring the model fairly.**
- Hits: when there are corrections, also run the model alone, with the pumps and zero reports. The judged reports are puddle and dried reports with a precise location, inside the block and inside the simulated days. In the report's own cell, the model "hits" when its depth (2 cm or more, or not) agrees with the report, is a "false alarm" when it has water the report denies, and "missed it" otherwise. Also show the hits of the run corrected with earlier reports (read before that day's own corrections). Expected on 3 December 2026: 22 of 35 alone, 25 of 35 with earlier reports.
- Blind basins: score of each basin = the longest run of consecutive days with end-of-day water of 2 cm or more, in the model-alone run, from the first simulated day up to today, in any cell within a disk of radius 3 cells (dx² + dy² ≤ 9); a point's cell is x = floor((lon − west) / (east − west) × 135), y = floor((north − lat) / (north − south) × 135). AUC against 3,000 random non-river cells from a Park–Miller generator (seed 12345; next = seed × 16807 mod 2147483647, value = seed / 2147483647; each try draws x = floor(value × 135) and then y the same way, and a river cell is redrawn); ties count half; 0.5 = chance. Expected: 0.649 now.
- Press places of 2026 count as wet when the day's highest depth is 2 cm or more in their 3 × 3 cells on the event day ± 1.
- 2023 replay: simulate 15 January to 30 June 2023 from dry ground, with the rain alone (zero reports, zero pumps); measure in the window 1 March to 30 June (peak, warning and risk percentile). The warning is the first day in the window the city's 7-day risk reaches 25 % of its peak. A press place counts as wet when its 3 × 3 cells hold water 3 or more days in a row; basin runs count up to 30 June. For the exposure test of 2023, mosquitoes start 21 days after standing water reaches half its maximum. Expected: warning in week 11 (18 March 2023), model peak in week 19, real peak in week 20, so **9 weeks of warning** and a peak 1 week early; AUC 0.565; press places wet 3 of 5. The server computes this once and stores it; pages read these stored numbers.

**Map layers for pages** (computed by the server, so pages only draw them): for today and for each visible week, one character per cell. Water: the number of cutoffs among 0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1 and 1.5 m that the depth reaches (0 to 9); today's layer uses today's highest depth, a week layer the week's highest. Mosquitoes: `min(9, round(v × 9))`, where v is the normalized 7-day risk at its highest from today to today + 14 (today's layer) or over the week's simulated days (week layer). River cells are `r`. A week gets a layer when it has simulated days. Week layers are compressed (runs of 4 or more zeros as `.length.` in base 36).

## 5. The daily summary

The server writes one JSON summary per block per calculation; every page reads it. It holds:
- a version, the generation time (UTC), today's date and epidemiological week, the terrain and engine used, the block (`area`) and the grid;
- the visible days (today − 14 to the last forecast day) with today's index;
- rain: daily mm, last 7 days (today − 6 to today), next 7 days, the rest of the forecast and its last day, and the source in both languages;
- the forecast: city mosquito peak, whether it falls at the end of the forecast, days to cases, the date and week cases start;
- dengue: Minsa by district (cases 2026 and 2025, rate per 100,000, cases of the week), the department totals (in both languages), the peak week and the context text (Spanish);
- the measurement: hits alone and with earlier reports, false alarms, missed, press places wet of total, AUC and number of basins;
- the visible weeks with their start dates and whether each is forecast;
- the zones (section 4 "Per zone"): water by day (hectares and deepest cm), today's and next 7 days' deepest cm, days in a row, mosquitoes by week, today's value and level, the next-2-weeks value, level and peak, priority rank, score, reasons and action in both languages, exposed places, reports, pumps, reference place, district, center and bounds;
- the map layers (today's and per week), the pumps with their source links, the 2023 result, and the calculation (by whom, seconds, reports used, worst balance error).
Keep it under 300 KB (about 223 KB is expected).

**When it runs.** The scheduler checks every 15 s and runs when the summary is missing, lacks a generation time, is from an earlier Lima date, is more than 6 hours old (counted from its generation time; new rain forecast), or 2 minutes after the last new report (each new report restarts the wait, so reports arriving together share one run). One run at a time, stopped after 900 s; a failed run keeps the previous summary, and the run conditions are checked again at the next check (a run asked for by reports waits for another report, the 6-hour mark or a new day); the new summary replaces the old one atomically. The live weather request has a 20 s timeout and falls back to the stored backup. A run takes about 30 to 40 s on the CPU.

## 6. Screens

Pages share a header with the WAVECUDO mark, the page's role (Home and How it works show the mark alone), links to Home, How it works, Health team, 3D map and AI agents, and the language button. The report page uses a compact bar instead (mark, a back link to the zone or Home, reports waiting to be sent, language, hand switch); the 3D page leaves out its own link and adds the mode switch, the engine label and the block selector. Pages target Android Chrome on phones first, and desktop. While data loads, a "Loading…" line; fetches have a timeout and retry, and after 8 s the line says to reload if it takes more than half a minute. Home, My zone and Health team show a calculation status line, checked every 20 s ("a new calculation is ready · refresh", "recalculating in N min").

**Language.** Spanish is the original. The language comes from `?lang=es|en` (also remembered as the choice), then the visitor's choice with the ES/EN button (remembered on the device), then the browser's language. Texts the server builds for pages come in both languages (zone reasons and actions, rain source, dengue totals, news marks); server error messages are in Spanish. Place names, institutions, news quotes, notes people write and the MCP tool names stay as they are.

**Home** (`/`).
- The city alert as a risograph poster band: the top line "Piura · Castilla · Veintiséis de Octubre" with the short date at the right; the kicker "ALERTA DE ZANCUDO EN LA CIUDAD" ("CITYWIDE MOSQUITO ALERT"); the level word huge ("ALTA", "MEDIA" or "BAJA"; high when any zone is high, medium when any is medium, else low); the date of the mosquito peak as a giant number with the month beside it; one sentence (expected with the stored weather backup: "Many mosquitoes will hatch in 6 zones, and quite a few in 7 more. Mosquitoes born from the storm water peak around December 11.", adding " or later" when the peak falls at the end of the forecast).
- The two waves: three columns (Water: storm date and mm; Mosquitoes: peak date; Cases: from date) and one small chart with water by day (blue) and mosquitoes by week (fuchsia) on the same date axis, each at its own scale, today as a dotted line, the forecast part shaded, the start of cases as an amber dashed line when that date falls inside the chart (otherwise the line and its legend entry are left out).
- "How is your zone doing?": address search (Nominatim, at least 3 characters, up to 6 results, only those inside the zones) and "Use my location" (GPS). Then the area line, the play timeline and the zone map (section 7), with a pull-up card: tap a zone to see its name and reference place, level chip, a mini two-waves chart, one sentence with what is coming and what to do, and buttons "Report here" and "See my zone". The zone last opened in My zone (or last reported) is remembered and its card opens on arrival.
- "What to do at home this week": 3 numbered steps (empty, scrub and cover containers; repellent and bed nets; fever: go to the health center).
- The 6 roles (resident, brigade, health team, journalists and AI, 3D map, how it works) and a footer with the calculation status, terrain and rain source.

**How it works.** The chain in 6 steps (rain, terrain, water in the street, mosquito, people exposed, priorities and route). Then what corrects the calculation, as 6 cards: resident reports, brigades, news, satellite radar (the 26 November 2026 storm showed almost 0 hectares: radar barely sees water between houses), dengue cases, AI agents. How often it is right (hits, AUC with a plain verdict, press-reported flooded places, 2023 warning, read from the summary), what runs automatically, the known limits (short downtown floods are missed with 30 m terrain; pumping data partly assumed; the water scheme gives where and how long, and leaves arrival times out; each city block is calculated on its own; the 2023 replay covers the main block) and a glossary.

**My zone** (`zone?z=E7`). Opening it remembers the zone on the device.
- The zone's alert as a poster band (level; the giant peak date when the peak is still ahead and the level is low or higher; a sentence about the peak) and the two waves for the zone.
- "What to do" as numbered steps. At high or medium level: "Before <peak − 3 days>" (today + 7 when the peak is missing; "Now, this week" once that date has passed) empty, scrub and cover containers; repellent and bed nets; fever with body aches: go to the health center and do not self-medicate. At low or no level: one step, "Once a week, check containers". Then, when they apply: "Do not walk through the water" (today's deepest 10 cm or more), "More rain is coming" (next 7 days' deepest more than today's + 5 cm), and "Report what you see".
- A reports card whenever the zone has water reports from the last 10 days: how many the model missed (or "The model showed it too"), and whether a "dried up" report from the last 10 days exists, or a request for one.
- The zone map (section 7, zone view) with layer buttons "Water today" and "Mosquitoes" (mosquitoes first when the level is low or higher and today's deepest is under 10 cm), its legend and tappable markers.
- Mosquitoes by week as bars: past and current weeks solid fuchsia, forecast weeks with a halftone pattern, this week outlined.
- Places with many people (up to 6, then "and N more"), with water or mosquitoes nearby and a link when the press reported them flooded.
- Reports (up to 8) with status chips, origin, source link, "the model said X cm" and the note (first 140 characters).
- "How sure is this?" with the hit counts. Dengue in the district from Minsa (cases, rate per 100,000, the text "Minsa marks districts above 30 in red", the week's cases, the source, and that official data stops at the district).
- Share (system share sheet, or copy the link) and "Report here" fixed at the bottom.

**Report** (`report?z=E7`, phone). Three big buttons with subtitles: "Hay agua en la calle" ("There is water in the street"), "Recipientes con agua" ("Containers with water"), "Ya se secó" ("It dried up"). The main buttons sit on the side of the holding thumb, with a left/right-hand switch remembered on the device.
- Every photo step offers the back camera and "Upload photo".
- Water: optional photo, then depth with the body scale (puddle ~5 cm, ankle ~12, mid-calf ~30, knee ~50, waist ~100).
- Containers: a photo is required, then one tap on each container with its type (bucket, tire, tank, other) and undo; the uploaded photo carries the tap marks. When the camera fails to open, a "sample yard" drawing lets people try it; it stays on the phone.
- Then the map step, with the help line "Tap the map where it is, or use your GPS": the interactive map (section 7) where a tap places a pin that can be dragged, or "My GPS"; "See the whole city" and "Zoom to zone E7". Reports anywhere in Piura (latitude −5.30 to −5.10, longitude −80.75 to −80.52) are accepted; outside the modeled block they are kept and count once that block is modeled; a point outside Piura, from GPS, a tap or a dragged pin, is refused on the phone.
- "When": today, yesterday, two days ago, other date (up to today). "From a news story" fold-out with its link (origin `noticia`).
- Send. Photos are reduced to 800 px, JPEG quality 0.7. When the phone is offline, or the server answers an error other than 400 or 413, the report waits on the phone and is retried on load and when the connection returns (on a retry, 429 and 5xx stay queued and other errors count as rejected); the page shows how many are waiting and how many the server rejected; when the phone is out of storage it says "try without a photo".
- Done screen: what was reported and in which zone, what it changes (different per type), its status and when it expires, "the map updates in about 3 minutes", and buttons "See zone <id>" (or "See the map" when no zone is known) and "New report".

**Health team** (`team`). Five headline figures and three tabs: "Priorities and route" (Priorities, Route), "Did we get it right?", and "What the server found" with a count of news waiting for review (News, then Updates under "Other sources for the calculation").
- Priorities: the ranked list (top 10, "Show more zones" adds 10) with rank, zone, reference place, level chip, a water chip when today's deepest is 10 cm or more, reasons, action and a checkbox to add the zone to the route; the zone map colored by level with "zone · rank" labels and the route outlined. A detail panel for the chosen zone.
- Route: the chosen zones in order (remembered on the device; a floating route bar shows while zones are checked), a date (default tomorrow) and an optional brigade name, and the link `brigade?route=C4,E5&date=<date>&brigade=<name>&c=<brigade code>` with "Copy link", "Open as health brigade ›" and "Send via WhatsApp" (a wa.me link).
- "Did we get it right?": hits alone and with reports, false alarms, missed puddles, blind basins with the AUC and a fixed verdict ("a bit better than chance"), press places, the 2023 warning, a forecast to check later, a report-by-report table and where the model fails.
- News: the server's findings (section 9). Each candidate shows its place, quote, link and warning marks; marked candidates are listed after unmarked ones. Approve (only when located), "Place" (for candidates still unlocated) or "Move" (located) opens a map where a tap inside the block approves it at that point, Hide, and Undo (back to pending, for approved or hidden ones). A "hide all marked" button, and "Search now (last day)" and "Search the last week" with a confirmation ("up to ~26 of the N credits left").
- Updates: the daily calculation (with "Recalculate now", team only), the rain forecast, Minsa (entered by hand), pumps (by hand, assumed flows flagged), the Sentinel-1 radar, and Cerca Perú ("not connected yet").

**Brigade** (`brigade?route=C4,E5&date=…&brigade=…&c=…`). The route as numbered stops with progress, a warning when the route's date differs from today, and, when the link has an empty route, a card with a button that opens a sample route of today's 3 highest-priority zones. Each stop has its action and a "Directions" link ("Cómo llegar") (Google Maps walking directions to the zone center). A stop screen shows "What to do here" (the action, 2 places, 2 reports to verify, the model's water there), tries the GPS on its own, and asks:
- "Is there water in the street?": None / Puddle 5 / Ankle 12 / Mid-calf 30 / Knee 50 / Waist 100 cm;
- container counters (bucket, tire, tank, other, + and −);
- "What was done?": breeding sites removed, fumigated, residents or school warned.

"Send and continue" sends, with origin `brigada`, the code and today's date: a water report when the depth is above 0; a "dried up" report only when None is chosen, the GPS is inside the zone, and the zone had model water of 2 cm or more or a puddle report; and a containers report when any were counted. The note holds the brigade name, the route date, the actions done and, when the GPS fix is missing or outside the zone, "location: zone center". When the GPS fix is missing or outside the zone, the report goes to the zone center with `approx_location` (it counts for priorities and leaves the map as it is). Done stops are stored per route and date, and the day ends with a summary.

**3D map** (`map3d`). The page is an atlas page like the others (cream header, side panel and timeline); only the map is at night, framed like a screen inside the page. In it: the terrain in 3D with three.js, tinted by height (low ground dark) and hill-shaded with light from the northwest, the streets of Esri World Dark Gray Base as light lines with their names (tiles `…/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, zoom 16, a 2048 px texture, given `contrast(1.6) brightness(1.05)` and blended with `screen` over the shaded relief), water glowing cyan with additive blending (about `#1f9eff` shallow to `#52ebff` deep), only where depth is 2 cm or more and not on the river, its opacity `min(0.62, 0.22 + depth_m/0.6) × 0.9` (× 0.55 during the second wave) so streets stay visible under it; in the second wave, fuchsia hatching on the ground and 1,400 small fuchsia particles rising where mosquitoes hatch. The camera starts close and tilted; drag turns, wheel or pinch zooms, right-click or two fingers move, and a "Starting view" button resets it, with that help line on the map (on screens of 820 px or less only the button shows). Layers and legend are folding panels (layers open on desktop, folded on phones). The water runs on the GPU (WebGPU compute shader) over the whole weather record (Now: 92 past days + 16 forecast days; 2023: 15 January to 30 June 2023); the timeline shows today − 48 days to the end of the forecast in Now, and 1 March to 30 June 2023 in 2023 mode. A play button runs 5 days per second and pauses 2.6 s with a banner at today ("today · what follows is forecast") or, in 2023, at the second wave ("three weeks later"); a day slider sits over a chart of rain, standing water, mosquitoes and the real dengue cases (amber dashed: the department in Now, Piura district in 2023). The label switches from "FIRST WAVE · THE WATER" to "SECOND WAVE · THE MOSQUITO" (plus " · forecast" after today). Modes "Now · El Niño 2026" and "2023 · check".
- Layers (on by default: streets, zones, pumps): streets, zones, reported flooding (UNOSAT polygons, press places and the blind basins as diamonds, green when the model wets them), satellite radar (GFM), dengue by district (Now), schools and health (with universities and markets), pumps (Now). Reports always show: in Now mode as 3D pins (blue cylinders by depth, white cones for dried, amber cones for containers).
- Side panel: hectares with water, days of the longest puddle and zones with many mosquitoes (zones with container weight of 3 or more also count), these three following the slider's day; and days from today to the mosquito peak (Now) or weeks of warning before the 2023 case peak (fixed per simulation); then what is happening now (Now), places with many people, reports (with a link to the photo), "Is the model right?", a zone-by-week calendar of the top 12 zones, the satellite radar passes, and the water balance with the engine used and its run time (with `?test`, also the GPU-versus-CPU comparison).
- New reports are checked every 15 s (and announced between open tabs), then the season is simulated again and the reports list flashes. When WebGPU is missing it uses the CPU engine and says so. `?test` compares GPU and CPU; `?engine=cpu` forces the CPU; `?day=` opens a day.

The 3D map can show any city block whose terrain is ready (section 8; Home lists only modeled blocks), because it runs the water in the browser: the header shows the block's name, a selector when there are several, and "+ see another part", which leads to the home map to ask for one. Requesting a block crops its terrain at once, so it can be seen in 3D right away, before the server models it.

**AI agents** (`agents`). For journalists and AI assistants: a live client of the MCP server (section 10). It shows the connection ("connected · wavecudo 0.2.0 · MCP 2025-06-18 · 6 read-only tools"), an example conversation built from live tool calls ("Which Piura neighborhoods should be fumigated first this week, and why? How reliable is this?"), then the tools with the page's own bilingual descriptions and their input shapes, a "Try" panel with an editable JSON input and a "Run ›" button that sends the JSON-RPC message and shows the message and the response, how to connect an assistant (stdio config and the HTTP address), and the open data links.

## 7. Maps

Leaflet 1.9.4. OpenStreetMap tiles in cool gray (`grayscale(1) sepia(.12) contrast(1.05) brightness(1.04)` on the tile pane) so the map stands apart from the cream page. Pan, pinch zoom, + and − buttons and, on the zone maps, a "back to the starting view" button; the mouse wheel zooms only after a click on the map, and stops again when the pointer leaves it. On the 64-zone maps and the report map, outside the modeled block the map is darkened (45 % ink) and the block has a dark border and the label "MODELED AREA · 4.2 × 4.1 KM". Zones have thin lines and small monospace labels at their northwest corner (on the Home, Team and news place-on-map maps they hide below zoom 13.25). Overlays use multiply blending so streets stay readable, like ink on paper.

**Cell layers.** The value of each 30 m cell (0 to 9) is interpolated bilinearly between neighboring cell centers at 6 pixels per cell, then turned into color classes, so puddles have rounded edges; the lowest class fades in over its edge. Each layer image is built once per page load and cached. Water in 4 classes: 2–10 cm, 10–30 cm, 30–50 cm, over 50 cm, from light to dark blue. Mosquitoes in 3 classes: few, quite a few, many, from light to dark fuchsia. Where both overlap they print purple. River cells stay clear.

**Home map play.** Above the map a play button and a week slider from the first visible week to the alert: each step shows that week's water and mosquito cells; the label reads "Semana 47 · 22 nov.–28 nov." ("Week 47 · Nov 22–Nov 28"), with "this week" or "forecast" when it applies, and the figure caption follows ("Fig. 1 · the 64 zones, week 47"). The last step is "Alert: next 2 weeks · water today", the default view, where alert zones show their name in solid ink (many mosquitoes) or boxed (quite a few). Play advances one week every 1.1 s and stops at the alert. Tapping a zone opens its card; tapping outside the block offers that block (section 8).

**Zone map.** Fits the zone (its neighbors show at the edges, with thin borders and their names), pumps within about 1 km, a thick border on the zone, its name in an ink chip, the water or mosquito layer, and markers that show their text when tapped: school or university (blue square), health center (white circle with a fuchsia cross), market (amber square), water report (blue drop), containers (amber circle), dried (white circle), pump (green circle with B).

**Team map.** Zones filled by level (fuchsia high, amber medium), labels "C4 · 1" for the listed zones, the route outlined in ink. The "place on map" map for news uses the same map with empty zones; a tap gives the point.

**Report map.** Section 6, Report.

## 8. City blocks

The city is modeled in blocks the size of the main one, aligned with it so they tile edge to edge. A block is named by its offset from the main one in blocks east and south: `b0_0` is the main block, `b1_0` the one to its east, `b0_-1` the one to its north.

- Anyone can request a block from the home map: the "Another part of the city" button above the map zooms out and explains what to do; tapping outside the modeled area marks that block and offers "Ask for this area". The area line above the map shows the current block's name, or a selector when two or more blocks are modeled.
- A new block is named after its center with OpenStreetMap reverse geocoding (Nominatim, zoom 14): city or district and neighborhood, for example "Veintiséis de Octubre · Ciudad de Dios"; offline it stays "Block <id>". The request is stored with status `requested`; at most 20 requests wait at once, and 5 per address every 10 minutes. Points outside the terrain mosaic are refused with a plain message.
- Modeling a block: crop its terrain from the mosaic (same format as `relieve-fabdem.json`; cell size from the latitude), then run the daily calculation for it. With `MODEL_REQUESTED_AREAS=true` the server models requested blocks on its own, after the main block, and refreshes modeled blocks once a day; there is also a command to model one by hand.
- Pages show the chosen block (`?area=b1_0`, remembered on the device). A block still waiting for its calculation falls back to the main one. With two or more modeled blocks an area selector appears above the home map. Other blocks show on the maps with a dashed outline and their status ("modeled · tap it", "requested", "failed").
- Requesting a block crops its terrain at once (under a second), so the 3D map can show it right away; the daily summary for its pages comes when the server models it.
- Known limits, stated in "How it works": each block is calculated on its own, so water leaving a block is lost to its neighbor; the 2023 replay was measured on the main block.

## 9. News search

Once per Lima day, at the first check at or after 7:00 (the loop checks every 60 s, so a server started later searches then), and on demand from the team page (team only), with the Firecrawl key:
- **Search**: `POST https://api.firecrawl.dev/v2/search` with source `news`, `country: PE`, `location: Piura,Piura,Peru`, `tbs: qdr:d` (last day; `qdr:w` for a week on demand), three Spanish queries about flooding in Piura, `limit: 10` each, keeping `news` and `web` results. "New" means the URL is missing from the stored list of seen URLs (at most 2,000 kept). Keep only new articles whose title or summary names Piura, Castilla or Veintiséis de Octubre and water (inundación, aniego, agua empozada, lluvia…).
- **Read**: `POST https://api.firecrawl.dev/v2/scrape` with formats `markdown` and `json` (a schema and a prompt). The extraction returns each place with water or already dry: the place, district, depth if the article gives it, date and a short literal quote. Places in other towns and vague places are excluded by the prompt, and places with district "otro" are dropped. At most 4 new articles are read per run (`onlyMainContent: true`), and reading stops when 5 more credits would pass the cap; a failed read is still marked as seen.
- **Locate**: Nominatim bounded to the block, with "Av.", "Jr.", "Ca.", "Urb." and "AA.HH." written in full; for a crossing try the crossing, then the first street; reject a result in another district; otherwise "not located" for the team to place by hand.
- **Warning marks** on each candidate, in both languages (they inform; the team decides): *outside the area* (exists in Piura, with distance and direction), *other city* (that name exists only outside Piura), *other district* (Tambogrande, Sullana, Catacaos…), *vague* ("centro de Piura"), *not in the text*, *quote not literal* (by word pairs), *from a video* (the phrase is a video title on the page), *not on the map* (not on OpenStreetMap under that name: place it by hand), *already in the reports* (same source and within 300 m, or same place). *Outside the area*, *other city* and *not on the map* are checked for candidates that stayed unlocated and are outside *other district* and *vague*. *Quote not literal* fires when fewer than 60 % of its consecutive word pairs (at least 3 pairs) are in the text.
- Candidates wait for the team's review before they reach the model. Approve turns a candidate into a report (origin `noticia`, link and quote, 30 cm marked approximate when the article omits the depth) and asks for a recalculation (with the usual 2-minute wait); approving a repeated one is refused; Undo returns an approved or hidden candidate to pending, removes its report and also asks for a recalculation. The candidate list is re-read and merged at the end of each search so approvals made meanwhile are kept.
- **Credits**: count credits after each call (Firecrawl's `creditsUsed` when given; otherwise search 2 per 10 results, a JSON read 5) and stop a run when the month has reached `FIRECRAWL_MONTHLY_CAP` (default 900; checked at the start of a run and before each read, so the three searches can pass it by a few credits). During development, tests use a stubbed Firecrawl; a single live search tests this feature once.
- The key stays on the server: it lives in `.env.local` and is read from the environment.

## 10. MCP server

A read-only MCP server so an AI assistant can query the same data. Six tools, each with `area` (block id, default `b0_0`) and `idioma` (`es` default, or `en`); results come as JSON text plus `structuredContent`; every tool has read-only annotations. Errors: a place that cannot be found returns `{"error": …}` with `isError`; bad or unknown parameters return the text "Error: …" with `isError`; an unknown tool is a JSON-RPC error −32602; an invalid request −32600, an unknown method −32601, unreadable JSON −32700. The server accepts protocol versions 2025-06-18, 2025-03-26 and 2024-11-05, answers `ping`, returns empty `resources/list` and `prompts/list`, and reports version 0.2.0.

| Tool | Input | Returns |
|---|---|---|
| `zone_forecast` | `zone` (A1–H8, any case), else `lat` and `lon`, else `place` (street, school, landmark) | zone, reference place, district, date, water (hectares today, deepest cm, next 7 days cm, days in a row), mosquito level for the next 2 weeks and peak date, priority rank out of the zone count with reasons and action, the number of exposed places and of reports, and a confidence sentence with the hit counts |
| `weekly_priorities` | `limit` 1–20 (default 5), `district` (case- and accent-insensitive) | date, city mosquito peak, first week of cases, and the top zones with reference place, district, level, peak, today's deepest water, reasons and action |
| `places_at_risk` | `type` (school, health, university, market), `zone`, `limit` 1–50 (default 10) | total and places, most people first, with water nearby, mosquitoes nearby, from when, and the press link when flooded |
| `recent_reports` | `zone`, `days` 1–30 (default 3), `type` | total and up to 20 reports, newest first, with date, zone, type, depth (null when approximate), origin, status, note and source |
| `model_accuracy` | (empty) | the hit counts, AUC with its meaning, the 2023 result, where the model fails, and the forecast to check later |
| `sources` | (empty) | where each piece of data comes from and its license |

A place name is looked up first among the exposed places and zone reference names in the summary (case-insensitive substring), then with Nominatim bounded to the block. The server instructions tell the assistant to cite the date and the model's accuracy when it gives a forecast.

Two transports:
- **stdio**, for Kiro, Cursor or any MCP client: `{"mcpServers": {"wavecudo": {"command": "node", "args": ["<folder>/<built MCP entry file>"]}}}`, shown with the real path on the AI agents page and in the README.
- **Streamable HTTP**, stateless, JSON responses, at `POST /api/agents` and also at `/mcp`; GET answers 405; requests whose Origin host differs from the Host are refused (403); bodies over 20,000 bytes are a parse error (400); a request with only notifications gets 202; batches are accepted; at most 120 requests per address every 10 minutes. The app's own AI agents page calls `/api/agents`.

## 11. Server

One Next.js server serves the pages, the API, the MCP endpoint and runs the scheduled jobs. Runtime data lives in the data folder (`DATA_DIR`, default `data/runtime/`: reports, photos, news candidates, credits, blocks, summaries), a persistent volume in production; `assets/` is read-only.

"Team only" routes need the team key (`TEAM_KEY`, sent as a header after the team signs in on the team page with it; it is remembered on that device) or a request from the server machine itself.

| Route | What |
|---|---|
| `GET /api/reports` | all reports (photos are served separately) |
| `POST /api/reports` | one report: `type, lat, lon, date` (YYYY-MM-DD, today's Lima date when missing; the server accepts any valid date; the phone limits it to today), `origin` (`gps, map, brigada, noticia`; anything else becomes `map`), `depth_cm` (1–200 for water), `approx_depth`, `containers` (invalid types dropped, the first 30 kept; the report fails when none is valid), `photo` (JPEG data URL, checked by its first bytes, optional), `source_url` (http:// or https:// followed by 4–300 characters without spaces, `<`, `>` or quotes), `note` (up to 240 characters, `<` and `>` removed), `precision` (GPS accuracy in m, rounded and capped at 100,000), `approx_location`, `brigade_code`. Numbers must be finite and inside the Piura box. 413 when the body is empty or over 600,000 bytes; at most 40 accepted reports per address every 10 minutes (429). A `brigada` report counts as a brigade report when it carries the right code; otherwise it is stored as a resident report. Stores the photo as `photos/<12 hex>.jpg`. |
| `GET /api/status` | the last calculation (when, how long, reports used), a pending one, and whether one is running |
| `POST /api/recalculate` | run now (team only) |
| `GET /api/brigade-code` | the brigade code (team only) |
| `GET /api/news` | news candidates, marks, credits and the last search |
| `POST /api/news/search`, `POST /api/news/review` | search now (`{period: "qdr:d" | "qdr:w"}`; 400 when the key is missing; 202, and the running search continues when one is already running); review a candidate (`approve`, with optional `lat, lon` to place it; `hide`; `undo`) (team only) |
| `GET /api/areas`, `POST /api/areas` | the blocks, their status and whether their terrain is ready; request the block containing `lat, lon` (201 with the block, or the existing one; terrain crop and naming run in the background; 5 accepted requests per address every 10 minutes) |
| `POST /api/agents`, `POST /mcp` | the MCP server |

- The brigade code is random (8 hex characters), created on first start and kept outside the repository (`.brigade`).
- Every response sends `Cache-Control: no-cache`.
- Only public files are served: pages, styles, scripts, public data (the summaries, the blocks registry, each block's terrain and summary, the data files) and report photos. Keys, server code, raw report and candidate files answer 404, also for HEAD.
- Node runs with `--use-system-ca` (in `NODE_OPTIONS`) so HTTPS calls use the system's certificates.

## 12. Visual design

Three looks, one system.

**Atlas (base).** A printed city atlas: cream paper `#f4efe3`, darker paper `#ebe3d1`, ink `#1d1a16`, muted ink `#6b6252`, lines `#cfc3aa`, panel `#faf6ec`. Fraunces (600) for page titles, card titles and h3; IBM Plex Mono for section headings (uppercase, letter-spaced, with a rule to the right), labels, chips and table headers; Inter Tight for body text and table cells; Anton for poster numbers. Square corners, except round play buttons and markers and the step icons of How it works (10 px). Buttons are ink rectangles with mono uppercase text; secondary buttons are outlined. Maps are figures with a caption ("FIG. 1 · THE 64 ZONES, MOSQUITO ALERT IN 2 WEEKS") and a pull-up card with a hard 4 px ink shadow overlapping the map. Numbered steps use big Anton numerals. Tabler icons (webfont) on the main pages. Emojis appear only where they help a quick read on a phone or in a dense panel: the report page (hand switch, body scale, container types, upload, map buttons, news fold-out, date, done and waiting marks), waiting marks in status lines, check marks in the team's report table and in "Copied ✓" / "Link copied ✓" and the brigade page, and the 3D side panel lists.

**Risograph (alerts).** Two inks over paper: blue `#0b5cd6` (water) and fuchsia `#e5277a` (mosquitoes), with amber `#d9770f` for cases and green `#2e7d4f` for good news. Alert bands use a halftone dot pattern in the level's ink, the level word in Anton at 78 px (66 px on phones), the date as a giant fuchsia number at 96 px (84 px) with the blue month at 44 px beside it (side by side), slightly misregistered like a riso print, inks multiplied.

**Night (inside the 3D map only).** Map background `#05080c`, overlay panels `rgba(5,8,12,.8)` with lines `#2a3a4c` and text `#dce6f0`; water cyan `#36d1ff` glowing, mosquitoes `#ff3d8d`, press-flooded places and markets `#ffb347`, dengue districts as a red fill `rgba(220,30,60,.04–.18)` with a dashed `#c2362b` border, pumps `#50e68c` (the same color on the map and in the legend); same fonts. The 3D page's timeline chart sits on paper and uses the atlas inks (cases amber `#d9770f`). The map frame has a 2 px ink border and a hard 5 px ink shadow; everything around it is atlas.

The brand mark everywhere: WAVE in blue and CUDO in fuchsia, Anton, uppercase. Layout works from 360 px phones to desktop; on phones action buttons sit at the bottom within thumb reach. The app is silent.

## 13. Technical design

- **Next.js** (App Router, current stable release) with **TypeScript** on Node.js 22, one repository.
- **Pages**: one route per screen. Pages render their frame on the server and their data-heavy parts (maps, charts, the report flow) as client components; Leaflet, three.js and the WebGPU engine load with `next/dynamic(..., { ssr: false })`. Leaflet 1.9.4, three.js 0.170.0 and geotiff.js 2.1.3 from npm; fonts through `next/font` (Fraunces, IBM Plex Mono, Inter Tight, Anton); Tabler icons webfont 3.19.0.
- **Shared model**: the terrain, water (CPU), mosquito, analysis and summary code is one set of modules under `src/model/`, used by the server and by the 3D page. The WebGPU water engine is a WGSL compute shader with the same scheme and the same balance accounting.
- **API**: route handlers under `src/app/api/` with `export const runtime = "nodejs"`.
- **Jobs**: `instrumentation.ts` starts the scheduler once per server process (daily calculation, every 6 hours, 2 minutes after the last new report, news at 7:00 Lima, requested blocks). The calculation runs in a worker thread so the server keeps answering; one at a time, guarded by a lock file in the data folder.
- **MCP**: the official TypeScript SDK (`@modelcontextprotocol/sdk`): a route handler with the Streamable HTTP transport, and a stdio entry (`npm run mcp`) sharing the same tool code.
- **Storage**: JSON and JSONL files in the data folder, written atomically (write to a temp file, then rename). Report photos are served by a route that reads them from that folder.
- **Environment**: `.env.local` holds the real values and stays out of git; `.env.example` lists `FIRECRAWL_API_KEY`, `FIRECRAWL_MONTHLY_CAP`, `TEAM_KEY`, `DATA_DIR`, `MODEL_REQUESTED_AREAS`. Both are in the workspace already.
- **Commands**: `npm run dev`, `npm run build`, `npm start`, `npm test` (the fast behavior tests: model, HTTP routes, MCP tools, news with the stub), `npm run test:e2e` (the Playwright browser scenarios at phone and desktop sizes), `npm run calc` (one calculation now, `-- --area <id>` for a block, `-- --2023` to redo the replay), `npm run mcp` (stdio MCP server).
- **Deployment**: a VPS. `output: "standalone"`, a `Dockerfile` (Node 22, multi-stage build) and a persistent volume mounted at `DATA_DIR`, served over HTTPS (phones need it for the camera and GPS). The terrain mosaic is downloaded into the volume on first start when it is missing. A `docker compose` file runs the same image locally.

## 14. Quality

Tests check behavior through the public interfaces only: the pages in a real browser, the HTTP routes, the MCP tools and the calculation command. They drive the app the way a visitor or a client does and check what it shows or returns; internal modules, snapshots and implementation details stay out of the tests.

- **Model** (through `npm run calc` and the summary it writes, with the stored weather backup):
  - the mass balance error stays below 0.1 % every day and every depth stays at 0 or above, with reports, persistence and pumps;
  - the GPU and CPU engines agree (the 3D page's `?test`, in a browser with WebGPU);
  - the expected numbers of sections 4 and 6 hold with the stored weather backup and today set to 3 December 2026: 2023 warning in week 11 (18 March), 9 weeks before the real peak, and model peak 1 week early; city mosquito peak 11 December and cases from 27 December (week 52); 6 high zones (C4, E5, E7, E8, E4, C3) and 7 medium; hits 22 of 35 alone and 25 of 35 with earlier reports (± 2); AUC within 0.01 of 0.649 now and 0.565 in 2023;
  - property-based: random sequences of reports (water, dried, containers, approximate) keep the balance below 0.1 % and every depth at 0 or above.
- **Browser scenarios** (Playwright, phone and desktop sizes):
  - home loads the alert, the two waves and the map; play walks the weeks and stops at the alert; tapping a zone opens its card; search and GPS (mocked) choose a zone;
  - my zone shows its alert, steps, layers and markers with their texts;
  - the report flow for each type, with the camera mocked, places a pin, sends it, and the report appears in the zone with "not verified"; offline, it waits and is sent when the connection returns;
  - the team page ranks zones by level then score, builds a route and its brigade link; a brigade report with the code shows as confirmed, and one with a wrong code as a resident report;
  - requesting a block outside the area stores it as requested and shows it on the map;
  - every page shows all its interface text in the chosen language, in English and in Spanish;
  - the browser console stays free of errors on every page.
- **HTTP routes**: validation of reports (types, numbers, dates, box, size, rate limit), team-only routes answer only callers with the team key, private files answer 404.
- **MCP tools**: each tool called as a client would, over stdio and HTTP, returns the documented shape; errors come back with `isError`.
- **News**: with Firecrawl stubbed, a search creates candidates with the right marks, approve and undo work, a repeated approval is refused, credits are counted.
- **Accessibility**: labeled controls, alt texts, focus states, every color paired with a word (levels have names).

## 15. Work order

Build in this order, so each step leaves a complete app:
1. Data loading, terrain, the CPU water engine with the balance check, the mosquito model, the summary and the 2023 replay; check the expected numbers.
2. Server, reports API, scheduler; Home, My zone and Report with their maps.
3. Health team and Brigade.
4. 3D map with the WebGPU engine.
5. MCP server and the AI agents page.
6. News search; city blocks.

## 16. Repository

- Start a git repository in this folder, branch `main`.
- Commit as work progresses, one logical change per commit, in English: a short imperative subject ("Add the report flow") and, when useful, a body that says what changed and why.
- `.env.local`, `.brigade`, `data/runtime/` and the terrain mosaic stay out of every commit; the existing `.gitignore` covers them (add `.next/` to it).
- License the code under MIT and keep the data licenses in a `DATA-LICENSES.md` (FABDEM CC BY-NC-SA 4.0: non-commercial; Open-Meteo CC BY 4.0; OpenStreetMap ODbL; the rest as cited in section 3).

## 17. Deliverables

Code only; we review and test the result ourselves.
- The Next.js app of sections 5 to 11 with its `Dockerfile` and compose file, ready to deploy on a VPS.
- The MCP server of section 10 (stdio and HTTP).
- The calculation command and the stored 2023 result.
- The behavior tests of section 14.
- npm scripts: `dev`, `build`, `start`, `test`, `test:e2e`, `calc`, `mcp`.
- A `README.md` with how to run it locally, deploy it on a VPS and connect an assistant to the MCP server.
- `.env.example` kept in step with the variables the code reads.
