---
inclusion: always
---

# Wavecudo: product

Wavecudo is an early-warning web app for Piura, Peru. Heavy rain floods the streets (first wave). Standing water breeds *Aedes aegypti* (the mosquito, *zancudo* in Peruvian Spanish). About a month later dengue cases rise (second wave). The app shows each neighborhood where the water is, when the mosquitoes will hatch and what to do. The health team gets a ranked list of zones to fumigate and a route for its brigades. It is the project for the Frankenstein category of a hackathon: GPU flood simulation, a mosquito biology model, live weather, citizen reports, news read by an AI scraper and an MCP server, in one app.

## Source of truth

`BRIEF.md` is the specification. The specs in `.kiro/specs/` split it into six build steps and point back to its sections. When a spec, a steering file and the brief disagree, the brief wins. When the brief is silent, unclear or contradicts itself, stop and ask the user. Do not pick silently, and do not invent numbers.

`BRIEF.md` is about 65 KB, so read it by section. List the sections with `Select-String -Path BRIEF.md -Pattern '^## '`, then read the lines you need.

| Section | Topic |
|---|---|
| 1, 2 | Concept, place, "now", the 2023 test case, people |
| 3 | Data files in `assets/data/`, live sources |
| 4 | The model: terrain, water, pumps, mass balance, report corrections, mosquitoes, levels, zones, priority, measurement |
| 5 | The daily summary and when it runs |
| 6 | Screens (Home, How it works, My zone, Report, Health team, Brigade, 3D map, AI agents) |
| 7 | Maps (Leaflet) |
| 8 | City blocks |
| 9 | News search (Firecrawl) |
| 10 | MCP server |
| 11 | Server routes |
| 12 | Visual design |
| 13, 14 | Technical design, quality |
| 15 | Work order (the six specs) |
| 16, 17 | Repository, deliverables |

## Who uses it

- **Resident**: finds their zone, reads the alert and what to do, reports water, containers or a dried puddle from a phone (Android Chrome first).
- **Health team** (DIRESA Piura, municipality): ranked zones with reasons, a brigade route, news to review, "did we get it right?".
- **Brigade**: walks a route of zones on a phone and reports at each stop. Its reports count as confirmed.
- **Journalists and AI assistants**: read the same data through the MCP server.
- **Judges**: need to see that every number has a source and an honest measure of how often the model is right.

## Two waves, one time axis

The two waves share one time axis everywhere. Blue `#0b5cd6` is water, fuchsia `#e5277a` is mosquitoes, amber `#d9770f` is dengue cases, green `#2e7d4f` is good news. The logo writes WAVE in blue and CUDO in fuchsia (Anton, uppercase).

## Languages

- Code, comments, docs, tests, commit messages: US English.
- Interface: bilingual. Spanish (Peru) is the original, English is for visitors and judges. Server-built texts for pages come in both languages. Server error messages are in Spanish.
- Place names, institutions, news quotes, notes people write and the MCP tool names are never translated.
