---
inclusion: always
---

# Wavecudo: folders and naming

The hooks in `.kiro/hooks/` and the `data-auditor` agent depend on these paths, so keep them.

```
src/
  app/        Next.js routes: page.tsx files, layout, api/ route handlers, /mcp
  ui/         client components (maps, charts, report flow), the i18n dictionary, shared styles
  model/      shared pure TypeScript: terrain, water (CPU), mosquito, analysis, summary, replay2023,
              calendar (epidemiological weeks, Lima date), prng, types. Used by the server AND the 3D page.
  gpu/        WebGPU water engine (WGSL compute shader), browser only
  server/     Node-only code: DATA_DIR storage, reports store, scheduler, calculation worker, weather,
              rate limits, team auth, news, areas, brigade code
  mcp/        MCP tool definitions (shared), the stdio entry
  instrumentation.ts
scripts/      command entry points (calc)
tests/        Vitest behavior tests
e2e/          Playwright scenarios
assets/       read-only sourced data (data/, dem/)
data/runtime/ runtime data (gitignored)
```

- `src/model/` and `src/gpu/` never import Node modules (`fs`, `path`, `worker_threads`) or React. Input and output go through `src/server/`. This keeps one model for the server and the browser.
- Page and UI files live only under `src/app/` and `src/ui/`. The two-languages hook watches them.
- Files are `kebab-case.ts`. Components are `PascalCase` exports. Code identifiers are English.

## Spanish data, English code

Field names in `assets/data/` are Spanish. Map them to English once, in the loader (`src/server/assets.ts` for files, a pure mapper in `src/model/` for shapes). The rest of the code sees only English names.

| File field | Code name |
|---|---|
| `norte, sur, oeste, este, columnas, filas, celda_m` | `north, south, west, east, columns, rows, cellMeters` |
| report `tipo`: `charco`, `recipientes`, `seco` | `type`: `water`, `containers`, `dried` |
| `fecha, recibido, origen, fuente_url, nota` | `date, receivedAt, origin, sourceUrl, note` |
| `profundidad_cm, profundidad_aprox` | `depthCm, approxDepth` |
| report `origen` values `gps, map, brigada, noticia` | stay as they are on the wire; `news` is not used |
| pump `nombre, tipo, q_ls, q_origen, desde, hasta, fuente` | `name, kind, flowLps, flowSource, from, to, source` |
| place `nombre, tipo, detalle, alumnos`: `colegio, salud, universidad, mercado` | `name, kind, detail, students`: `school, health, university, market` |

The HTTP API uses English snake_case field names as BRIEF.md section 11 lists them (`depth_cm`, `approx_depth`, `source_url`). Wire values that the brief spells in Spanish (`charco`, `recipientes`, `seco`, `brigada`, `noticia`) stay in Spanish on the wire and map to English inside the code.
