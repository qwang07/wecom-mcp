import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DocPermissionApi } from "../api/permission";

export function registerDocPermissionTools(
  _server: McpServer,
  _permissionApi: DocPermissionApi,
): void {
  // Populated by T-E.42..45: doc_get_permission / doc_set_join_rule /
  // doc_set_member / doc_set_security.
}
