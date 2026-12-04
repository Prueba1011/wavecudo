// A small JSON-RPC client of the MCP server over HTTP, for the AI agents page.
export const MCP_PATH = "/api/agents";
export const PAGE_PROTOCOL = "2025-06-18";

export interface RpcExchange {
  message: unknown;
  response: unknown;
  status: number;
}

let nextId = 0;

/** Sends one JSON-RPC message as it is and returns what the server answered (any status). */
export async function send(message: unknown): Promise<RpcExchange> {
  const response = await fetch(MCP_PATH, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify(message),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  let body: unknown = null;
  if (text.length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { message, response: body, status: response.status };
}

export class McpCallError extends Error {}

/** A request that must succeed: returns its result or throws with the server's message. */
export async function request<T>(method: string, params: Record<string, unknown> = {}): Promise<{ message: unknown; result: T }> {
  const message = { jsonrpc: "2.0", id: ++nextId, method, params };
  const { response, status } = await send(message);
  const answer = response as { result?: T; error?: { message: string } } | null;
  if (!answer || answer.error || status >= 400) throw new McpCallError(answer?.error?.message ?? `HTTP ${status}`);
  return { message, result: answer.result as T };
}

export async function notify(method: string): Promise<void> {
  await send({ jsonrpc: "2.0", method });
}

export interface ToolInfo {
  name: string;
  title?: string;
  description: string;
  inputSchema: { properties?: Record<string, { type?: string; enum?: string[]; minimum?: number; maximum?: number; pattern?: string }> };
}

export interface ToolCall<T> {
  message: unknown;
  data: T;
  isError: boolean;
}

/** Calls a tool and returns its structured answer. */
export async function callTool<T>(name: string, args: Record<string, unknown>): Promise<ToolCall<T>> {
  const { message, result } = await request<{ structuredContent?: T; content?: { text: string }[]; isError?: boolean }>("tools/call", {
    name,
    arguments: args,
  });
  if (result.isError && !result.structuredContent) throw new McpCallError(result.content?.[0]?.text ?? "tool error");
  return { message, data: result.structuredContent as T, isError: Boolean(result.isError) };
}

/** "{ zone?: "A1".."H8", limit?: 1-20 }" from a tool's input schema, without the common area and idioma. */
export function signature(tool: ToolInfo): string {
  const fields = Object.entries(tool.inputSchema.properties ?? {})
    .filter(([key]) => key !== "area" && key !== "idioma")
    .map(([key, p]) => {
      const shape = p.enum
        ? p.enum.map((v) => `"${v}"`).join(" | ")
        : p.minimum !== undefined
          ? `${p.minimum}-${p.maximum}`
          : p.pattern === "^[A-Ha-h][1-8]$"
            ? `"A1".."H8"`
            : (p.type ?? "string");
      return `${key}?: ${shape}`;
    });
  return fields.length === 0 ? "{ }" : `{ ${fields.join(", ")} }`;
}
