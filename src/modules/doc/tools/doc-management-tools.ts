import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DocumentApi } from "../api/document";

export function registerDocManagementTools(_server: McpServer, _documentApi: DocumentApi): void {
  // Populated by T-E.2 (create) / T-E.3 (rename) / T-E.4 (delete) /
  // T-E.5 (get_info) / T-E.6 (share).
}
