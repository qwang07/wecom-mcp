import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SmartsheetApi } from "../api/smartsheet";

export function registerSmartsheetTools(_server: McpServer, _smartsheetApi: SmartsheetApi): void {
  // Populated by T-E.12..36 (25 tools):
  //  - sheet ops: add / delete / update / get (T-E.12..15)
  //  - view ops: add / delete / update / get (T-E.16..19)
  //  - field ops: add / delete / update / get (T-E.20..23)
  //  - record ops: add / delete / update / get (T-E.24..27)
  //  - field_group ops: add / delete / update / get (T-E.28..31)
  //  - content_priv: get / update / create_rule / update_rule_members / delete_rule (T-E.32..36)
}
