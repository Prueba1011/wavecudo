# Design: MCP server and the AI agents page

Source: BRIEF.md sections 10, 6, 11, 13. Steering: `honest-numbers.md`, `guardrails.md`.

## Overview

```
Kiro / Cursor    ── stdio ──► src/mcp/stdio.ts ─┐
AI client / /agents page ─ POST /api/agents or /mcp ─► route ─┼─► src/mcp/server.ts (tools) ─► summary-<area>.json (DATA_DIR)
                                                              │                              └─► Nominatim (place lookup, bounded)
```

One tool module, two transports. The tools read the summary through a function that takes a block id.

## Files

| File | Role |
|---|---|
| `src/mcp/tools.ts` | The six tool definitions: name, description (English), input schema, annotations, handler |
| `src/mcp/summary-access.ts` | Reads `summary-<area>.json` from `DATA_DIR`, caches by file modification time |
| `src/mcp/place-lookup.ts` | Place name → zone: exposed places and zone reference names, then Nominatim bounded to the block |
| `src/mcp/format.ts` | Builds the common parts: date, hit-count sentence, language choice |
| `src/mcp/server.ts` | `createServer()` registers the tools, instructions and version |
| `src/mcp/stdio.ts` | Stdio entry |
| `src/mcp/http.ts` | HTTP handler with the checks of requirement 2 around the SDK transport |
| `src/app/api/agents/route.ts`, `src/app/mcp/route.ts` | Route handlers calling `http.ts` (`runtime = "nodejs"`) |
| `src/ui/agents/` | `AgentsPage`, `ConnectionLine`, `ExampleConversation`, `ToolList`, `TryPanel`, `ConnectBox`, `OpenData`, `mcp-client.ts` |

## Decisions

**SDK usage.** Use the SDK's server class and its Streamable HTTP transport in stateless mode with JSON responses (`sessionIdGenerator: undefined`, `enableJsonResponse: true`), and its stdio transport. A new server and transport instance per HTTP request keeps it stateless. Check the current SDK API with the context7 server before writing code, because the web-standard transport and the schema helpers change between versions.

**Protocol rules the SDK may not give.** The checks in requirement 2.3 to 2.8 and the exact JSON-RPC codes sit in `http.ts` before the SDK: method check (405), Origin against Host (403), byte count (400 with a −32700 body), notification-only detection (202), the rate limit (429). Unknown tool as −32602 and bad parameters as `isError` text must be confirmed against the SDK's behavior with a test first. If the SDK differs, wrap the tool call handler. Protocol version negotiation accepts the three versions from the brief, and the `initialize` answer echoes the client's version when it is one of them, otherwise the latest.

**Tool results.** Each handler returns an object. The wrapper makes `content: [{ type: "text", text: JSON.stringify(obj) }]` and `structuredContent: obj`. Errors from the place lookup return `{ error }` with `isError: true`. Parameter errors return text `Error: …` with `isError: true`, in the chosen language.

**Language.** The summary holds both languages for reasons, actions and totals. The handler picks one. Keys of the result are English in both languages.

**Confidence sentence.** Built in `format.ts` from the summary's `measurement` fields: hits alone, hits with earlier reports, total judged, and AUC. Example shape (the numbers come from the summary): "On <date> the model matched 22 of 35 reported puddles on its own and 25 of 35 with earlier reports; AUC <x>." The tool texts never contain the literal numbers. Every forecast-style answer includes `date` and `confidence`.

**Zone lookup order.** `zone` → `lat` and `lon` → `place`. A point outside the block gives `{ error }` with the block's bounds. A place found in the summary uses its zone. A Nominatim hit is accepted only inside the block bounds. Names compare case-insensitively with accents removed.

**Tool shapes.** Field names in the results:

- `zone_forecast`: `zone, referencePlace, district, date, water {hectaresToday, deepestCmToday, deepestCmNext7Days, daysInARow}, mosquitoes {level, peakDate}, priority {rank, of, reasons, action}, exposedPlaces, reports, confidence`.
- `weekly_priorities`: `date, cityMosquitoPeak, firstCaseWeek, zones[{zone, referencePlace, district, level, peakDate, deepestCmToday, reasons, action}], confidence`.
- `places_at_risk`: `total, places[{name, kind, people, zone, waterNearby, mosquitoesNearby, from, pressUrl}], date, confidence`.
- `recent_reports`: `total, reports[{date, zone, type, depthCm, origin, status, note, sourceUrl}]`.
- `model_accuracy`: `hits {alone, withEarlierReports, judged, falseAlarms, missed}, auc {value, meaning}, replay2023 {…}, whereItFails[], forecastToCheck {…}`.
- `sources`: `sources[{name, used, url, license}]`.

These are our choices where the brief lists content without names. Confirm in review.

**Built stdio file.** `esbuild` bundles `src/mcp/stdio.ts` to `dist/mcp/stdio.js` (Node 22, ESM or CJS as the SDK needs). `npm run mcp` runs `tsx src/mcp/stdio.ts` in development and the built file in production images. The page's connect box shows the absolute path of `dist/mcp/stdio.js` computed on the server (`process.cwd()`), as the brief says "with the real path". In the Docker image the path is the image path, which the README explains.

**Stdout.** In stdio mode only protocol messages go to stdout. Logs go to stderr.

**Agents page.** `mcp-client.ts` is a small JSON-RPC client over `fetch('/api/agents')`: `initialize`, `notifications/initialized`, `tools/list`, `tools/call`. The example conversation calls `weekly_priorities` (limit 3) and `model_accuracy` on load, and shows the calls and the assistant-style answers composed from the returned fields (no AI inference: the "assistant" text is a template over the fields, labeled "example built from live tool calls"). The Try panel starts with a valid `tools/call` message and shows the raw response.

**Descriptions.** The description of each tool and of each input field, the one an MCP client and its model read, is written in English. The `idioma` parameter changes only the language of the answers. The /agents page shows its own bilingual descriptions from `src/ui/i18n/` next to the tool names, as the brief says. Tool names stay as they are.

## Security notes

- Read-only: no tool writes anything. The tools never read raw report files, candidate files or secrets, only the summary.
- Photo links in `recent_reports` are not included (only text fields), so the summary stays the only source.
- The Origin check blocks browsers from other sites calling the HTTP endpoint. Non-browser clients send no Origin and pass.
- Rate limit by address (spec 2's limiter, bucket `mcp`, 120 per 10 minutes).

## Testing strategy

- **Protocol tests** (`tests/mcp/protocol.test.ts`): a small test client for HTTP (`fetch`) and for stdio (spawn the entry, JSON lines).
- **Tool tests** (`tests/mcp/tools.test.ts`): each tool over both transports, with a summary produced once by the calculation on the pinned day, in both languages, valid and invalid parameters, a place in the summary and a place through a Nominatim stub (`NOMINATIM_URL`).
- **Playwright** for `/agents`.
- A test checks that no tool answer contains a literal of the expected numbers unless it equals the summary's value (guards against hard-coded text).

## Correctness properties

Each property holds for every input the generators produce. Each one is tested with fast-check against the public interfaces (the tools over stdio and HTTP, the HTTP endpoint), on the summary of the pinned day. The test names start with the property number.

**Property 1: results are mirrored.** For any valid call to any of the six tools, `content[0].text` parses to an object equal to `structuredContent`.
_Validates: Requirements 1.6_

**Property 2: tools are read-only and described in English.** For any `idioma` and any tool in `tools/list`, the read-only annotation is set and the tool description and every input field description are English text.
_Validates: Requirements 1.5, 1.7_

**Property 3: answers keep their shape across languages.** For any tool and valid parameters, the answers with `idioma` `es` and `en` have the same keys and the same numbers; only the text fields change language.
_Validates: Requirements 3.1, 4.1 to 4.6_

**Property 4: forecasts carry their reliability.** For any valid call to `zone_forecast`, `weekly_priorities` or `places_at_risk`, the answer holds the summary's date and a confidence sentence with the summary's hit counts.
_Validates: Requirements 4.8_

**Property 5: ranges are enforced.** For any `limit` or `days` outside its range, or any unknown parameter name, the answer is "Error: …" with `isError`. For any value inside its range, the answer is a normal result and its list has at most `limit` items (`recent_reports` at most 20).
_Validates: Requirements 3.3, 4.2 to 4.4, 4.9_

**Property 6: zones resolve the same way.** For any zone code A1 to H8 written in any mix of upper and lower case, `zone_forecast` answers that zone in upper case. For any point inside a zone's bounds it answers that zone, and for any point outside the block it answers `{error}` with `isError`.
_Validates: Requirements 4.1, 3.2_

**Property 7: lists come in their stated order.** For any parameters, `places_at_risk` lists places by people, most first, and `recent_reports` lists reports newest first, all dated within the asked number of days.
_Validates: Requirements 4.3, 4.4_

**Property 8: the district filter ignores case and accents.** For any district name of the summary written with any case and with or without accents, `weekly_priorities` returns only zones of that district.
_Validates: Requirements 4.2_

**Property 9: the HTTP envelope rules hold.** For any body over 20,000 bytes the endpoint answers 400 with a parse error, for any foreign Origin host 403, and for any GET 405.
_Validates: Requirements 2.3 to 2.5_

**Property 10: a batch answers like its parts.** For any list of valid requests, sending them as one batch gives, matched by id, the same results as sending them one by one.
_Validates: Requirements 2.7_
