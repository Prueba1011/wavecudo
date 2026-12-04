// Streamable HTTP, stateless, JSON responses (BRIEF.md section 10): POST /api/agents and POST /mcp.
// The envelope rules (method, Origin, size, rate limit, notifications, batches, JSON-RPC errors) are checked here;
// each request then gets its own server instance, so nothing is kept between requests.
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { clientAddress, json } from "../server/http";
import { allowed, record } from "../server/rate-limit";
import { createServer } from "./server";

export const MAX_BODY_BYTES = 20_000;
const LIMIT = 120;
const WINDOW_MS = 10 * 60_000;
const ANSWER_TIMEOUT_MS = 30_000;

type Id = string | number;
type Message = Record<string, unknown>;

const rpcError = (id: Id | null, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

/** A transport for one HTTP request: it hands the messages to the server and collects the answers by id. */
class RequestTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: (message: JSONRPCMessage) => void;
  private readonly waiting = new Map<Id, (answer: Message) => void>();

  async start(): Promise<void> {}

  async send(message: JSONRPCMessage): Promise<void> {
    const m = message as Message;
    if (("result" in m || "error" in m) && (typeof m.id === "string" || typeof m.id === "number")) {
      this.waiting.get(m.id)?.(m);
      this.waiting.delete(m.id);
    }
  }

  async close(): Promise<void> {
    this.onclose?.();
  }

  /** Delivers a request and waits for its answer. */
  ask(message: Message & { id: Id }): Promise<Message> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(message.id);
        resolve(rpcError(message.id, -32603, "Internal error: no answer in time"));
      }, ANSWER_TIMEOUT_MS);
      this.waiting.set(message.id, (answer) => {
        clearTimeout(timer);
        resolve(answer);
      });
      this.onmessage?.(message as unknown as JSONRPCMessage);
    });
  }

  tell(message: Message): void {
    this.onmessage?.(message as unknown as JSONRPCMessage);
  }
}

function isValid(m: unknown): m is Message {
  if (!m || typeof m !== "object" || Array.isArray(m)) return false;
  const msg = m as Message;
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return false;
  return msg.id === undefined || typeof msg.id === "string" || typeof msg.id === "number";
}

const idOf = (m: unknown): Id | null => {
  const id = m && typeof m === "object" ? (m as Message).id : undefined;
  return typeof id === "string" || typeof id === "number" ? id : null;
};

async function answer(messages: unknown[]): Promise<Message[]> {
  const transport = new RequestTransport();
  const server = createServer();
  await server.connect(transport);
  try {
    const pending: Promise<Message>[] = [];
    for (const m of messages) {
      if (!isValid(m)) {
        pending.push(Promise.resolve(rpcError(idOf(m), -32600, "Invalid Request")));
      } else if (m.id === undefined) {
        transport.tell(m);
      } else {
        pending.push(transport.ask(m as Message & { id: Id }));
      }
    }
    return await Promise.all(pending);
  } finally {
    await server.close();
  }
}

function sameHost(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return true;
  try {
    const host = request.headers.get("host") ?? new URL(request.url).host;
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function mcpGet(): Response {
  return json(rpcError(null, -32000, "Method not allowed: send JSON-RPC with POST"), 405, { allow: "POST" });
}

export async function mcpPost(request: Request): Promise<Response> {
  if (!sameHost(request)) return json(rpcError(null, -32000, "Origin not allowed"), 403);

  const address = clientAddress(request);
  if (!allowed("mcp", address, LIMIT, WINDOW_MS)) {
    return json(rpcError(null, -32000, "Too many requests: wait a few minutes"), 429);
  }
  record("mcp", address);

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return json(rpcError(null, -32700, "Parse error: body over 20,000 bytes"), 400);
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return json(rpcError(null, -32700, "Parse error: body over 20,000 bytes"), 400);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json(rpcError(null, -32700, "Parse error"), 400);
  }

  const batch = Array.isArray(body);
  const messages = batch ? (body as unknown[]) : [body];
  if (messages.length === 0) return json(rpcError(null, -32600, "Invalid Request: empty batch"), 400);

  const answers = await answer(messages);
  if (answers.length === 0) return new Response(null, { status: 202, headers: { "cache-control": "no-cache" } });
  return json(batch ? answers : answers[0]);
}
