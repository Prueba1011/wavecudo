# Spec 5: MCP server and the AI agents page

Work order step 5 (BRIEF.md section 15): the MCP server and the AI agents page.

Source of truth: BRIEF.md section 10 (all of it), section 6 ("AI agents"), sections 11 and 13 (MCP), 14 (MCP tools). Specs 1 and 2 must be done. The summary is the only data source of the tools.

Done means: an AI assistant can connect over stdio or HTTP, call the six read-only tools and get documented answers with the model's accuracy attached, and the `/agents` page shows it live.

## Scope decisions

- The `wavecudo` entry in `.kiro/settings/mcp.json` is already there and runs `npm run --silent mcp`.
- The tools take `area` (block id, default `b0_0`) from the start. Only `b0_0` exists until spec 6. An unknown or unmodeled block gives the plain error of requirement 3.5.
- The stdio server reads the summary from `DATA_DIR` directly and needs no running web server.

## Requirement 1: protocol

**User story:** As an AI assistant client, I want a standard MCP server, so I can connect without special handling.

1. THE SYSTEM SHALL implement the MCP server with the official TypeScript SDK (`@modelcontextprotocol/sdk`) and report the server name `wavecudo` and version `0.2.0`.
2. THE SYSTEM SHALL accept protocol versions 2025-06-18, 2025-03-26 and 2024-11-05, answer `ping`, and return empty lists for `resources/list` and `prompts/list`.
3. THE SYSTEM SHALL return server instructions that tell the assistant to cite the date and the model's accuracy whenever it gives a forecast.
4. WHEN the JSON is unreadable THE SYSTEM SHALL answer JSON-RPC error −32700. WHEN the request is invalid, −32600. WHEN the method is unknown, −32601. WHEN the tool is unknown, −32602.
5. THE SYSTEM SHALL mark every tool with read-only annotations.
6. THE SYSTEM SHALL return each tool result as JSON text and as `structuredContent`.
7. THE SYSTEM SHALL write the description of every tool and of every input field in English, in `tools/list`, whatever the `idioma` of the call. `idioma` changes only the language of the answers.

## Requirement 2: transports

1. THE SYSTEM SHALL provide a stdio entry, started with `npm run mcp`, and as a built file that the page and the README show with its real path, in the form `{"mcpServers": {"wavecudo": {"command": "node", "args": ["<folder>/<built MCP entry file>"]}}}`.
2. THE SYSTEM SHALL provide Streamable HTTP, stateless, with JSON responses, at `POST /api/agents` and at `POST /mcp`.
3. WHEN `GET` is sent to either HTTP address THE SYSTEM SHALL answer 405.
4. IF the request's Origin host differs from the Host THEN THE SYSTEM SHALL answer 403.
5. IF the body is over 20,000 bytes THEN THE SYSTEM SHALL answer as a parse error with status 400.
6. WHEN a request holds only notifications THE SYSTEM SHALL answer 202.
7. THE SYSTEM SHALL accept batches.
8. THE SYSTEM SHALL allow at most 120 requests per address every 10 minutes and answer 429 beyond that.

## Requirement 3: common tool behavior

1. EVERY tool SHALL take `area` (default `b0_0`) and `idioma` (`es` default, or `en`), and answer texts in that language.
2. WHEN a place cannot be found THE SYSTEM SHALL return `{"error": …}` with `isError`.
3. WHEN parameters are bad or unknown THE SYSTEM SHALL return the text "Error: …" with `isError`.
4. THE SYSTEM SHALL read all data from the summary of the chosen block.
5. IF the block has no summary THEN THE SYSTEM SHALL answer with an error that says the block is not modeled yet.
6. THE SYSTEM SHALL keep the tool names, as they are, in English snake case: `zone_forecast`, `weekly_priorities`, `places_at_risk`, `recent_reports`, `model_accuracy`, `sources`.

## Requirement 4: the six tools

1. `zone_forecast` SHALL take `zone` (A1–H8, any case), else `lat` and `lon`, else `place` (street, school, landmark), and return: zone, reference place, district, date, water (hectares today, deepest cm, next 7 days cm, days in a row), mosquito level for the next 2 weeks and peak date, priority rank out of the zone count with reasons and action, the number of exposed places and of reports, and a confidence sentence with the hit counts.
2. `weekly_priorities` SHALL take `limit` 1–20 (default 5) and `district` (case- and accent-insensitive), and return: date, city mosquito peak, first week of cases, and the top zones with reference place, district, level, peak, today's deepest water, reasons and action.
3. `places_at_risk` SHALL take `type` (school, health, university, market), `zone` and `limit` 1–50 (default 10), and return the total and the places, most people first, with water nearby, mosquitoes nearby, from when, and the press link when flooded.
4. `recent_reports` SHALL take `zone`, `days` 1–30 (default 3) and `type`, and return the total and up to 20 reports, newest first, with date, zone, type, depth (null when approximate), origin, status, note and source.
5. `model_accuracy` SHALL take no input and return the hit counts, the AUC with its meaning, the 2023 result, where the model fails, and the forecast to check later.
6. `sources` SHALL take no input and return where each piece of data comes from and its license.
7. WHEN a place name is given THE SYSTEM SHALL look it up first among the exposed places and the zone reference names in the summary (case-insensitive substring), then with Nominatim bounded to the block.
8. EVERY forecast-style answer (`zone_forecast`, `weekly_priorities`, `places_at_risk`) SHALL carry the date and the hit counts, so the numbers are never given without their reliability (see `honest-numbers.md`).
9. THE SYSTEM SHALL validate ranges (limits, days) and answer "Error: …" with `isError` outside them.

## Requirement 5: the AI agents page

1. THE SYSTEM SHALL build `/agents` as a live client of the HTTP endpoint, replacing the placeholder of spec 2.
2. THE SYSTEM SHALL show the connection line "connected · wavecudo 0.2.0 · MCP 2025-06-18 · 6 read-only tools", built from the real `initialize` and `tools/list` answers.
3. THE SYSTEM SHALL show an example conversation built from live tool calls: "Which Piura neighborhoods should be fumigated first this week, and why? How reliable is this?", with the calls shown and the answers rendered.
4. THE SYSTEM SHALL list the tools with the page's own bilingual descriptions and their input shapes. The descriptions the MCP server itself sends in `tools/list` are separate and are in English only (requirement 1.7).
5. THE SYSTEM SHALL provide a "Try" panel with an editable JSON input and a "Run ›" button that sends the JSON-RPC message to `/api/agents` and shows the message and the response.
6. THE SYSTEM SHALL show how to connect an assistant: the stdio config with the real path, and the HTTP address.
7. THE SYSTEM SHALL show the open data links (the summary and the data files that are public).
8. THE SYSTEM SHALL show an error state when the endpoint cannot be reached or the summary is missing, and keep the rest of the page.
9. THE SYSTEM SHALL show every text in both languages, except the tool names, JSON and quotes.

## Requirement 6: build and docs

1. THE SYSTEM SHALL build the stdio entry into a single file under `dist/` with `npm run build`, and include it in the Docker image.
2. THE SYSTEM SHALL add the MCP section to `README.md`: both transports, the config for Kiro and Cursor, and a sample call.
3. THE SYSTEM SHALL list any variable it reads in `.env.example`.

## Requirement 7: tests for this step

1. THE SYSTEM SHALL have tests that call each tool as a client would, over stdio and over HTTP, and check the documented shape, the bilingual texts, and that every forecast-style answer carries the date and the hit counts.
2. THE SYSTEM SHALL have tests for the protocol rules (and that every description in `tools/list` is English, with no Spanish-only words in a sample list of Spanish markers): the three protocol versions, `ping`, the empty lists, the four JSON-RPC errors, unknown tool −32602, bad parameters as `isError`, notifications giving 202, a batch, GET 405, a foreign Origin 403, a body over 20,000 bytes 400, and the 121st request in 10 minutes 429.
3. THE SYSTEM SHALL have a Playwright scenario for `/agents`: the connection line, the example conversation, a Try call that shows its response, both languages, no console errors.
4. THE SYSTEM SHALL stub Nominatim in these tests.

## Open questions

1. **Nominatim in server code.** Default: a test-only variable `NOMINATIM_URL` (default `https://nominatim.openstreetmap.org`) replaces the service in tests. Add it to `.env.example`. Spec 6 reuses it.
2. **`type` values for `recent_reports`.** The brief names no values. Default: accept both the English words (`water`, `containers`, `dried`) and the wire values (`charco`, `recipientes`, `seco`).
3. **`structuredContent` and output schemas.** Default: plain `structuredContent` objects, no declared output schema, to keep clients tolerant.
