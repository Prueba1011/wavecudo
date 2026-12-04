// Stdio entry for Kiro, Cursor or any MCP client: one JSON-RPC message per line. Only protocol messages go to stdout.
import fs from "node:fs";
import path from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server";

// An assistant starts this file from its own folder. Without DATA_DIR, data is read from the project folder
// (two levels above dist/mcp/stdio.js or src/mcp/stdio.ts).
if (!process.env.DATA_DIR?.trim() && process.argv[1]) {
  const root = path.resolve(path.dirname(process.argv[1]), "..", "..");
  if (fs.existsSync(path.join(root, "package.json"))) process.chdir(root);
}

const server = createServer();
server.connect(new StdioServerTransport()).catch((error: unknown) => {
  console.error("wavecudo MCP:", error);
  process.exit(1);
});
