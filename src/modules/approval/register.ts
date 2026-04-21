import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { APPROVAL_BASE_URL, createApiClient } from "../../api/client";
import type { TokenManager } from "../../auth/token-manager";
import { createApprovalApi } from "./api/approval";
import { createTemplateApi } from "./api/template";
import { registerApprovalTools } from "./tools/approval-tools";
import { registerTemplateTools } from "./tools/template-tools";

export function registerApproval(server: McpServer, tokenManager: TokenManager): void {
  const client = createApiClient(tokenManager, { baseUrl: APPROVAL_BASE_URL });
  const templateApi = createTemplateApi(client);
  const approvalApi = createApprovalApi(client);
  registerTemplateTools(server, templateApi);
  registerApprovalTools(server, approvalApi);
}
