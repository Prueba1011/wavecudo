// The MCP server: the six read-only tools, the instructions and the version. One definition for both transports.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import { callTool, hasTool, toolDefinitions } from "./tools";

export const SERVER_NAME = "wavecudo";
export const SERVER_VERSION = "0.2.0";
export const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;

const INSTRUCTIONS =
  "Read-only data from Wavecudo, a flood to dengue early warning for Piura, Peru: standing water, mosquitoes, priorities by zone and the model's accuracy. " +
  'Text fields are in Spanish unless idioma is "en". Whenever you give a forecast, cite its date and the model\'s accuracy (the confidence field, or the model_accuracy tool).';

export function createServer(): Server {
  const server = new Server(
    { name: SERVER_NAME, title: "Wavecudo · Piura flood to dengue", version: SERVER_VERSION },
    {
      capabilities: { tools: { listChanged: false }, resources: {}, prompts: {} },
      instructions: INSTRUCTIONS,
    },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: toolDefinitions() }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    if (!hasTool(name)) throw new McpError(ErrorCode.InvalidParams, `Unknown tool: ${name}`);
    return callTool(name, args ?? {});
  });
  server.setRequestHandler(ListResourcesRequestSchema, async () => ({ resources: [] }));
  server.setRequestHandler(ListPromptsRequestSchema, async () => ({ prompts: [] }));
  return server;
}
