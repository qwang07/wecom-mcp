import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerDrivePrompts } from "./drive-prompts";

export function registerAllPrompts(server: McpServer): void {
  registerDrivePrompts(server);
}
