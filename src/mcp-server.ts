// Builds the MCP server around the shared shop tools. Used over stdio (src/mcp.ts) and over
// HTTP at /mcp (src/server.ts). Price changes stay proposals; there is deliberately no "approve" tool.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { TOOLS, runTool } from "./tools.js";

export function makeMcpServer() {
  const server = new Server({ name: "mai-shago", version: "0.1.0" }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS.map(({ name, description, input_schema }) => ({ name, description, inputSchema: input_schema as any })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    try {
      const out = runTool(req.params.name, req.params.arguments ?? {}, "agent");
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
    } catch (e: any) {
      return { content: [{ type: "text", text: String(e?.message ?? e) }], isError: true };
    }
  });
  return server;
}
