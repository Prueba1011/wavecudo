---
inclusion: fileMatch
fileMatchPattern: ["src/app/**", "src/ui/**"]
---

# UI design rules

Source: BRIEF.md sections 6, 7, 12. Re-read the screen's paragraph before building it.

## Looks

- **Atlas (base).** Cream paper `#f4efe3`, darker paper `#ebe3d1`, ink `#1d1a16`, muted ink `#6b6252`, lines `#cfc3aa`, panel `#faf6ec`. Fraunces 600 for page titles, card titles and h3. IBM Plex Mono for section headings (uppercase, letter-spaced, a rule to the right), labels, chips and table headers. Inter Tight for body and table cells. Anton for poster numbers. Square corners, except round play buttons, markers and the 10 px step icons of How it works. Buttons are ink rectangles with mono uppercase text; secondary buttons are outlined. Maps are figures with a caption ("FIG. 1 · …") and a pull-up card with a hard 4 px ink shadow.
- **Risograph (alerts).** Blue `#0b5cd6`, fuchsia `#e5277a`, amber `#d9770f` (cases), green `#2e7d4f` (good news). Halftone dot pattern in the level's ink. Level word in Anton at 78 px (66 px on phones). The date as a giant fuchsia number at 96 px (84 px), with the blue month at 44 px beside it, slightly misregistered, inks multiplied.
- **Night (inside the 3D map only).** Map background `#05080c`, overlay panels `rgba(5,8,12,.8)`, lines `#2a3a4c`, text `#dce6f0`. Water `#36d1ff`, mosquitoes `#ff3d8d`, press-flooded places and markets `#ffb347`, pumps `#50e68c`. Map frame: 2 px ink border and a hard 5 px ink shadow. Everything around the map is atlas.
- Tabler icons on the main pages. Emojis only where the brief lists them (report page, waiting marks, check marks in the team table, "Copied ✓", brigade page, 3D side panel lists).
- The app is silent: no sounds.

## Behavior

- Phones first (Android Chrome, 360 px and up), then desktop. Action buttons sit at the bottom of phone screens, within thumb reach.
- Every color is paired with a word. Levels have names (ALTA / MEDIA / BAJA / NINGUNA, HIGH / MEDIUM / LOW / NONE). Controls have labels, images have alt text, focus states are visible.
- Loading: a "Loading…" line. Fetches have a timeout and retry. After 8 s the line says to reload if it takes more than half a minute.
- Home, My zone and Health team show the calculation status line, checked every 20 s.
- Leaflet maps follow BRIEF.md section 7: cool-gray OSM tiles, wheel zoom only after a click on the map, multiply-blended overlays.

## Two languages

- Every visible string (labels, buttons, headings, messages, placeholders, `aria-label`, `alt`, `title`) exists in `es` and `en` in the dictionary under `src/ui/i18n/`. No string literals in JSX. Components call `t("key")`.
- Language order: `?lang=es|en` (and remembered), then the ES/EN button (remembered on the device), then the browser language.
- Texts the server builds for pages (reasons, actions, rain source, dengue totals, news marks) arrive from the summary in both languages. Pages pick one. They never translate on the client.
- Dates and numbers format per language ("Semana 47 · 22 nov.–28 nov." and "Week 47 · Nov 22–Nov 28").
- Place names, institutions, news quotes, user notes and MCP tool names stay as they are.
