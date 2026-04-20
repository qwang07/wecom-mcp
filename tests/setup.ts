import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { loadConfig } from "../src/config";
import { createTokenManager } from "../src/auth/token-manager";
import { createApiClient, DRIVE_BASE_URL } from "../src/api/client";
import { createSpaceApi } from "../src/modules/drive/api/space";
import { createFileApi } from "../src/modules/drive/api/file";
import { createPermissionApi } from "../src/modules/drive/api/permission";

const config = loadConfig();
export const ADMIN_USERID = process.env.WECOM_ADMIN_USERID!;

export const tokenManager = createTokenManager(config);
export const apiClient = createApiClient(tokenManager, { baseUrl: DRIVE_BASE_URL });
export const spaceApi = createSpaceApi(apiClient);
export const fileApi = createFileApi(apiClient);
export const permissionApi = createPermissionApi(apiClient);

export async function callTool(server: McpServer, name: string, args: Record<string, unknown>) {
  const tools = (server as unknown as { _registeredTools: Record<string, { handler: Function }> })
    ._registeredTools;
  const tool = tools[name];
  if (!tool) throw new Error(`Tool ${name} not registered`);
  return tool.handler(args, {});
}
