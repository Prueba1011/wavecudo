// MCP clients for the tests, used as an AI assistant would: JSON-RPC over HTTP (POST /api/agents) and over stdio (the built entry).
// Also a local Nominatim stub, so a place lookup never reaches the live service.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { ROOT } from "./calc";

export type Rpc = Record<string, unknown>;

export interface McpClient {
  /** Sends one request and returns its answer. */
  rpc: (method: string, params?: Rpc) => Promise<Rpc>;
  /** Calls a tool and returns the result of tools/call. */
  call: (name: string, args?: Rpc) => Promise<{ content: { type: string; text: string }[]; structuredContent?: Rpc; isError?: boolean }>;
  close: () => Promise<void>;
}

let ids = 0;

/** Without a fixed address each request comes from another documentation address, so the rate limit does not get in the way. */
export function httpClient(url: string, address?: string): McpClient {
  const rpc = async (method: string, params: Rpc = {}): Promise<Rpc> => {
    const from = address ?? `198.51.${100 + (ids % 50)}.${(ids % 250) + 1}`;
    const response = await fetch(`${url}/api/agents`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": from },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++ids, method, params }),
    });
    return (await response.json()) as Rpc;
  };
  return {
    rpc,
    call: async (name, args = {}) => {
      const answer = await rpc("tools/call", { name, arguments: args });
      if (!answer.result) throw new Error(`tools/call ${name} failed: ${JSON.stringify(answer)}`);
      return answer.result as never;
    },
    close: async () => undefined,
  };
}

export const STDIO_ENTRY = path.join(ROOT, "dist", "mcp", "stdio.js");

export function stdioClient(env: Record<string, string>): McpClient {
  const child: ChildProcess = spawn(process.execPath, [STDIO_ENTRY], {
    cwd: ROOT,
    env: { ...process.env, WAVECUDO_OFFLINE: "1", ...env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const waiting = new Map<number, (answer: Rpc) => void>();
  let buffer = "";
  const stdoutLines: string[] = [];
  child.stdout?.on("data", (chunk) => {
    buffer += String(chunk);
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      stdoutLines.push(line);
      const answer = JSON.parse(line) as Rpc;
      const id = answer.id as number;
      waiting.get(id)?.(answer);
      waiting.delete(id);
    }
  });
  const rpc = (method: string, params: Rpc = {}): Promise<Rpc> =>
    new Promise((resolve, reject) => {
      const id = ++ids;
      const timer = setTimeout(() => reject(new Error(`stdio: no answer to ${method}`)), 30_000);
      waiting.set(id, (answer) => {
        clearTimeout(timer);
        resolve(answer);
      });
      child.stdin?.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  return {
    rpc,
    call: async (name, args = {}) => {
      const answer = await rpc("tools/call", { name, arguments: args });
      if (!answer.result) throw new Error(`tools/call ${name} failed: ${JSON.stringify(answer)}`);
      return answer.result as never;
    },
    close: async () => {
      // every line on stdout must be a protocol message
      for (const line of stdoutLines) JSON.parse(line);
      if (child.exitCode !== null) return;
      if (process.platform === "win32" && child.pid) spawnSync(`taskkill /pid ${child.pid} /T /F`, { shell: true });
      else child.kill();
    },
  };
}

/** A local Nominatim: "Catedral de Piura" (on Plaza de Armas) is inside the main block; any other query finds nothing. */
export const STUB_PLAZA = { lat: -5.19712, lon: -80.62662 };

export async function startNominatimStub(): Promise<{ url: string; queries: string[]; stop: () => Promise<void> }> {
  const queries: string[] = [];
  const server = http.createServer((req, res) => {
    const q = new URL(req.url ?? "/", "http://stub").searchParams.get("q") ?? "";
    queries.push(q);
    const found = /catedral/i.test(q) ? [{ display_name: "Plaza de Armas, Piura", lat: String(STUB_PLAZA.lat), lon: String(STUB_PLAZA.lon) }] : [];
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(found));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  return { url: `http://127.0.0.1:${port}`, queries, stop: () => new Promise((resolve) => server.close(() => resolve())) };
}
