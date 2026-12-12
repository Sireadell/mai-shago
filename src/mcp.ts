// MCP server over stdio: lets any MCP-capable agent (Claude Desktop, Claude Code, other agents)
// use the same shop tools on a local copy of the shop. The hosted version is at /mcp on the web app.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { getDb } from "./db.js";
import { makeMcpServer } from "./mcp-server.js";

getDb();
await makeMcpServer().connect(new StdioServerTransport());
