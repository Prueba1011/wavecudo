// The same MCP server at the conventional address /mcp.
import { mcpGet, mcpPost } from "../../mcp/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return mcpPost(request);
}

export function GET(): Response {
  return mcpGet();
}
