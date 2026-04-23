import { homedir } from "node:os";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { APPROVAL_BASE_URL, createApiClient } from "../../api/client";
import type { TokenManager } from "../../auth/token-manager";
import { createApprovalApi } from "./api/approval";
import { createTemplateApi } from "./api/template";
import { createTemplateCache, type TemplateCache } from "./cache";
import { registerApprovalResources } from "./resources";
import { registerApprovalTools } from "./tools/approval-tools";
import { registerTemplateTools } from "./tools/template-tools";

/**
 * Approval module entry point.
 *
 * @param server       — MCP server to register tools + resources on
 * @param tokenManager — shared access-token manager
 * @param corpId       — WeCom corp id; used to scope the template cache directory.
 *                       Required so we never collide caches across tenants.
 * @param options.cacheDir — override default ~/.wecom-mcp/ cache dir (tests use tmpdir).
 * @param options.templateCache — override the cache implementation entirely
 *                       (e.g. for contact-free unit tests of downstream handlers).
 */
export function registerApproval(
  server: McpServer,
  tokenManager: TokenManager,
  corpId: string,
  options: { cacheDir?: string; templateCache?: TemplateCache } = {},
): void {
  const client = createApiClient(tokenManager, { baseUrl: APPROVAL_BASE_URL });
  const templateApi = createTemplateApi(client);
  const approvalApi = createApprovalApi(client);
  const cache =
    options.templateCache ??
    createTemplateCache({
      corpId,
      cacheDir: options.cacheDir ?? join(homedir(), ".wecom-mcp"),
    });
  registerTemplateTools(server, templateApi, cache);
  registerApprovalTools(server, approvalApi);
  registerApprovalResources(server, cache);
}
