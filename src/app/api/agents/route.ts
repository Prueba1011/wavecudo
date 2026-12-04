// The MCP server over Streamable HTTP. The AI agents page calls this address.
import { mcpGet, mcpPost } from "../../../mcp/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return mcpPost(request);
}

export function GET(): Response {
  return mcpGet();
}
