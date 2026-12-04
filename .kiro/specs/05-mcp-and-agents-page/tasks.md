# Tasks: MCP server and the AI agents page

Specs 1 to 4 are done (spec 3 and 4 only matter for the shared frame). Commit after each numbered task. Check the SDK's current API with the context7 server first.

- [x] 1. SDK and summary access
  - Add `@modelcontextprotocol/sdk`. Write `summary-access.ts`, `format.ts`, `place-lookup.ts` (with `NOMINATIM_URL`, added to `.env.example`).
  - Check: reading `b0_0` works; a missing block returns the "not modeled yet" error.
  - _Requirements: 3.4, 3.5, 4.7_

- [x] 2. The six tools
  - `tools.ts` with English descriptions (tools and input fields), input schemas, annotations and handlers; `server.ts` with instructions and version 0.2.0.
  - Check: `tools/list` descriptions are all English; each tool returns its documented fields in both languages; ranges are enforced; forecast-style answers carry the date and the hit counts from the summary.
  - _Requirements: 1.1, 1.3, 1.5 to 1.7, 3.1 to 3.3, 3.6, 4.1 to 4.9_

- [x] 3. Stdio transport
  - `src/mcp/stdio.ts`, `npm run mcp`, the esbuild step to `dist/mcp/stdio.js`, wired into `npm run build`.
  - Check: spawn the built file, send `initialize`, `tools/list` and a `tools/call` by JSON lines, and read the answers. Nothing but protocol messages on stdout.
  - _Requirements: 2.1, 6.1_

- [x] 4. HTTP transport
  - `http.ts` and the routes `/api/agents` and `/mcp`: method, Origin, size, notifications, batches, rate limit, protocol versions, JSON-RPC errors.
  - Check: each rule of requirement 2 and 1.2 to 1.4 with a script before the tests exist. Confirm unknown tool gives −32602 and bad parameters give `isError`.
  - _Requirements: 1.2, 1.4, 2.2 to 2.8_

- [x] 5. Agents page
  - `/agents`: connection line, example conversation, tool list, Try panel, connect box with the real path, open data links, error states. Replace the placeholder.
  - Check: the page is live against `/api/agents`; the Try panel's default message runs and shows its response.
  - _Requirements: 5.1 to 5.9_

- [x] 6. Docs and image
  - README MCP section (stdio config for Kiro and Cursor, HTTP address, a sample call). Dockerfile includes `dist/mcp/stdio.js`.
  - Check: following the README on a clean clone works for stdio.
  - _Requirements: 6.1 to 6.3_

- [x] 7. Tests
  - Protocol, tools and Playwright scenarios of requirement 7, with the Nominatim stub.
  - Check: `npm test` and `npm run test:e2e` pass.
  - _Requirements: 7.1 to 7.4_
  - [x] 7.1 Property test for Property 1: results are mirrored. _Validates: Requirements 1.6_
  - [x] 7.2 Property test for Property 2: tools are read-only and described in English. _Validates: Requirements 1.5, 1.7_
  - [x] 7.3 Property test for Property 3: answers keep their shape across languages. _Validates: Requirements 3.1, 4.1 to 4.6_
  - [x] 7.4 Property test for Property 4: forecasts carry their reliability. _Validates: Requirements 4.8_
  - [x] 7.5 Property test for Property 5: ranges are enforced. _Validates: Requirements 3.3, 4.2 to 4.4, 4.9_
  - [x] 7.6 Property test for Property 6: zones resolve the same way. _Validates: Requirements 4.1, 3.2_
  - [x] 7.7 Property test for Property 7: lists come in their stated order. _Validates: Requirements 4.3, 4.4_
  - [x] 7.8 Property test for Property 8: the district filter ignores case and accents. _Validates: Requirements 4.2_
  - [x] 7.9 Property test for Property 9: the HTTP envelope rules hold. _Validates: Requirements 2.3 to 2.5_
  - [x] 7.10 Property test for Property 10: a batch answers like its parts. _Validates: Requirements 2.7_

- [x] 8. Hand over
  - Run `data-auditor`; fix findings or list them.
  - Not done: `data-auditor` runs once at the end of spec 6, over both specs.
  - Try the MCP tools from Kiro through the `wavecudo` entry in `.kiro/settings/mcp.json`.
  - Report: results, the three open questions and the result-shape choices. Stop and wait for review.
