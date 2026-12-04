// The MCP protocol rules over HTTP (POST /api/agents and /mcp) and over stdio, as an AI assistant client sees them.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { seedDataDir } from "./helpers/baseline";
import { httpClient, stdioClient, type McpClient, type Rpc } from "./helpers/mcp";
import { ensureBuild, startServer, type TestServer } from "./helpers/server";

let server: TestServer;
let dataDir: string;
let addressCounter = 0;

const nextAddress = (): string => `203.0.113.${++addressCounter % 250}`;

async function post(body: string, init: { address?: string; headers?: Record<string, string>; target?: string } = {}): Promise<Response> {
  return fetch(`${server.url}${init.target ?? "/api/agents"}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": init.address ?? nextAddress(), ...init.headers },
    body,
  });
}

const call = (id: number, method: string, params: Rpc = {}) => ({ jsonrpc: "2.0", id, method, params });

// Spanish words that would show a description was written for Spanish readers only.
const SPANISH_MARKERS = ["zona ", "zancudo", "lugares", "reportes", "prioridad", "colegio", "según", "días", "agua ", " del ", " las ", " los ", "qué"];

beforeAll(async () => {
  ensureBuild();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wavecudo-mcp-"));
  seedDataDir(inject("baselineDir"), dataDir);
  server = await startServer({ dataDir });
});

afterAll(async () => {
  await server?.stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("MCP over HTTP: the protocol", () => {
  it("answers initialize with the asked version among 2025-06-18, 2025-03-26 and 2024-11-05, the name, version 0.2.0 and the instructions", async () => {
    for (const version of ["2025-06-18", "2025-03-26", "2024-11-05"]) {
      const response = await post(JSON.stringify(call(1, "initialize", { protocolVersion: version, capabilities: {}, clientInfo: { name: "test", version: "1" } })));
      expect(response.status).toBe(200);
      const body = (await response.json()) as { result: { protocolVersion: string; serverInfo: { name: string; version: string }; instructions: string; capabilities: Rpc } };
      expect(body.result.protocolVersion).toBe(version);
      expect(body.result.serverInfo).toMatchObject({ name: "wavecudo", version: "0.2.0" });
      expect(body.result.instructions).toMatch(/date/i);
      expect(body.result.instructions).toMatch(/accuracy/i);
      expect(body.result.capabilities).toHaveProperty("tools");
    }
  });

  it("answers ping and empty resources and prompts lists", async () => {
    const answers = (await (await post(JSON.stringify([call(1, "ping"), call(2, "resources/list"), call(3, "prompts/list")]))).json()) as Rpc[];
    const byId = new Map(answers.map((a) => [a.id, a.result]));
    expect(byId.get(1)).toEqual({});
    expect(byId.get(2)).toEqual({ resources: [] });
    expect(byId.get(3)).toEqual({ prompts: [] });
  });

  it("gives the JSON-RPC errors: unreadable JSON −32700, invalid request −32600, unknown method −32601, unknown tool −32602", async () => {
    const parse = await post("{not json");
    expect(parse.status).toBe(400);
    expect(((await parse.json()) as { error: { code: number } }).error.code).toBe(-32700);

    const invalid = (await (await post(JSON.stringify({ id: 4, method: "ping" }))).json()) as { error: { code: number } };
    expect(invalid.error.code).toBe(-32600);

    const unknownMethod = (await (await post(JSON.stringify(call(5, "tools/destroy")))).json()) as { error: { code: number } };
    expect(unknownMethod.error.code).toBe(-32601);

    const unknownTool = (await (await post(JSON.stringify(call(6, "tools/call", { name: "delete_everything", arguments: {} })))).json()) as {
      error: { code: number };
    };
    expect(unknownTool.error.code).toBe(-32602);
  });

  it("answers bad or unknown parameters with an Error text and isError", async () => {
    for (const args of [{ limit: 0 }, { limit: 21 }, { limit: "five" }, { color: "red" }, { idioma: "fr" }]) {
      const answer = (await (await post(JSON.stringify(call(7, "tools/call", { name: "weekly_priorities", arguments: args })))).json()) as {
        result: { isError: boolean; content: { text: string }[] };
      };
      expect(answer.result.isError).toBe(true);
      expect(answer.result.content[0].text).toMatch(/^Error: /);
    }
  });

  it("answers 202 to a request that holds only notifications, and accepts batches", async () => {
    const note = await post(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }));
    expect(note.status).toBe(202);
    const notes = await post(JSON.stringify([{ jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1 } }]));
    expect(notes.status).toBe(202);

    const batch = (await (await post(JSON.stringify([call(1, "ping"), { jsonrpc: "2.0", method: "notifications/initialized" }, call(2, "tools/list")]))).json()) as Rpc[];
    expect(Array.isArray(batch)).toBe(true);
    expect(batch.map((a) => a.id).sort()).toEqual([1, 2]);
  });

  it("answers GET with 405 at both addresses and serves POST at /mcp too", async () => {
    for (const target of ["/api/agents", "/mcp"]) {
      const get = await fetch(`${server.url}${target}`);
      expect(get.status).toBe(405);
    }
    const viaMcp = (await (await post(JSON.stringify(call(1, "ping")), { target: "/mcp" })).json()) as Rpc;
    expect(viaMcp.result).toEqual({});
  });

  it("refuses a foreign Origin with 403 and accepts the page's own origin", async () => {
    const foreign = await post(JSON.stringify(call(1, "ping")), { headers: { origin: "https://evil.example" } });
    expect(foreign.status).toBe(403);
    const own = await post(JSON.stringify(call(1, "ping")), { headers: { origin: server.url } });
    expect(own.status).toBe(200);
  });

  it("answers a body over 20,000 bytes as a parse error with 400", async () => {
    const big = JSON.stringify({ ...call(1, "ping"), params: { pad: "x".repeat(20_100) } });
    const response = await post(big);
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { code: number } }).error.code).toBe(-32700);
  });

  it("allows 120 requests per address every 10 minutes and answers 429 to the 121st", async () => {
    const address = "192.0.2.77";
    for (let i = 0; i < 120; i++) {
      const ok = await post(JSON.stringify(call(i, "ping")), { address });
      expect(ok.status).toBe(200);
    }
    const blocked = await post(JSON.stringify(call(121, "ping")), { address });
    expect(blocked.status).toBe(429);
  });

  it("lists six read-only tools with English descriptions, whatever the idioma of the calls", async () => {
    const client = httpClient(server.url);
    const list = (await client.rpc("tools/list")).result as { tools: { name: string; description: string; inputSchema: { properties: Record<string, { description?: string }> }; annotations: Rpc }[] };
    expect(list.tools.map((t) => t.name).sort()).toEqual(["model_accuracy", "places_at_risk", "recent_reports", "sources", "weekly_priorities", "zone_forecast"]);
    for (const tool of list.tools) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
      const texts = [tool.description, ...Object.values(tool.inputSchema.properties).map((p) => p.description ?? "")];
      for (const text of texts) for (const marker of SPANISH_MARKERS) expect(text.toLowerCase()).not.toContain(marker);
    }
  });
});

describe("MCP over HTTP: properties", () => {
  it("Property 2: tools are read-only and described in English, for any idioma", async () => {
    const client = httpClient(server.url);
    await fc.assert(
      fc.asyncProperty(fc.constantFrom("es", "en"), fc.constantFrom("zone_forecast", "weekly_priorities", "places_at_risk", "recent_reports", "model_accuracy", "sources"), async (idioma, name) => {
        await client.call(name, { idioma, ...(name === "zone_forecast" ? { zone: "C4" } : {}) });
        const list = (await client.rpc("tools/list")).result as { tools: { name: string; description: string; annotations: Rpc }[] };
        const tool = list.tools.find((t) => t.name === name)!;
        expect(tool.annotations.readOnlyHint).toBe(true);
        for (const marker of SPANISH_MARKERS) expect(tool.description.toLowerCase()).not.toContain(marker);
      }),
      { numRuns: 8 },
    );
  });

  it("Property 9: the HTTP envelope rules hold (size 400, foreign Origin 403, GET 405)", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 20_001, max: 40_000 }), fc.domain(), async (size, host) => {
        const big = await post(JSON.stringify({ ...call(1, "ping"), params: { pad: "x".repeat(size) } }));
        expect(big.status).toBe(400);
        const foreign = await post(JSON.stringify(call(1, "ping")), { headers: { origin: `https://${host}` } });
        expect(foreign.status).toBe(403);
        const get = await fetch(`${server.url}/api/agents`);
        expect(get.status).toBe(405);
      }),
      { numRuns: 6 },
    );
  });

  it("Property 10: a batch answers like its parts", async () => {
    const valid = fc.constantFrom<[string, Rpc]>(
      ["ping", {}],
      ["tools/list", {}],
      ["tools/call", { name: "model_accuracy", arguments: {} }],
      ["tools/call", { name: "weekly_priorities", arguments: { limit: 3, idioma: "en" } }],
      ["tools/call", { name: "zone_forecast", arguments: { zone: "e7" } }],
    );
    await fc.assert(
      fc.asyncProperty(fc.array(valid, { minLength: 1, maxLength: 5 }), async (parts) => {
        const messages = parts.map(([method, params], i) => call(i + 1, method, params));
        const batch = (await (await post(JSON.stringify(messages))).json()) as Rpc[];
        for (const m of messages) {
          const alone = (await (await post(JSON.stringify(m))).json()) as Rpc;
          expect(batch.find((a) => a.id === m.id)).toEqual(alone);
        }
      }),
      { numRuns: 6 },
    );
  });
});

describe("MCP over stdio", () => {
  let client: McpClient;

  beforeAll(() => {
    client = stdioClient({ DATA_DIR: dataDir });
  });

  afterAll(async () => {
    await client?.close();
  });

  it("answers initialize, tools/list and a tools/call by JSON lines, with only protocol messages on stdout", async () => {
    const init = (await client.rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } })).result as {
      protocolVersion: string;
      serverInfo: { name: string; version: string };
    };
    expect(init.protocolVersion).toBe("2025-06-18");
    expect(init.serverInfo).toMatchObject({ name: "wavecudo", version: "0.2.0" });
    const list = (await client.rpc("tools/list")).result as { tools: unknown[] };
    expect(list.tools).toHaveLength(6);
    const result = await client.call("model_accuracy", { idioma: "en" });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toHaveProperty("hits");
    const unknown = await client.rpc("tools/call", { name: "nope", arguments: {} });
    expect((unknown.error as { code: number }).code).toBe(-32602);
  });
});
