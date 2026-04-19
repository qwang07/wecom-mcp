import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  APPROVAL_BASE_URL,
  CONTACT_BASE_URL,
  DOC_BASE_URL,
  DRIVE_BASE_URL,
  createApiClient,
  type ApiClient,
} from "../../src/api/client";
import { createTokenManager, type TokenManager } from "../../src/auth/token-manager";

let cachedTokenManager: TokenManager | null = null;

export function createTestTokenManager(): TokenManager {
  if (cachedTokenManager) return cachedTokenManager;
  cachedTokenManager = createTokenManager({
    corpId: process.env.WECOM_CORP_ID ?? "",
    corpSecret: process.env.WECOM_CORP_SECRET ?? "",
    adminUserid: process.env.WECOM_ADMIN_USERID,
  });
  return cachedTokenManager;
}

function client(baseUrl: string): ApiClient {
  return createApiClient(createTestTokenManager(), { baseUrl });
}

export const createContactClient = (): ApiClient => client(CONTACT_BASE_URL);
export const createApprovalClient = (): ApiClient => client(APPROVAL_BASE_URL);
export const createDriveClient = (): ApiClient => client(DRIVE_BASE_URL);
export const createDocClient = (): ApiClient => client(DOC_BASE_URL);

type RegisteredTool = {
  callback: (args: Record<string, unknown>, extra: unknown) => Promise<unknown>;
};

export async function callTool<T = unknown>(
  server: McpServer,
  toolName: string,
  args: Record<string, unknown>,
): Promise<T> {
  const tools = (server as unknown as { _registeredTools: Record<string, RegisteredTool> })
    ._registeredTools;
  const tool = tools[toolName];
  if (!tool) throw new Error(`Tool '${toolName}' is not registered`);
  return (await tool.callback(args, {})) as T;
}

export const TEST_CONSTANTS = {
  ADMIN_USERID: process.env.WECOM_ADMIN_USERID ?? "",
  TEST_USERID: process.env.TEST_USERID ?? "",
  TEST_DEPARTMENT_ID: Number(process.env.TEST_DEPARTMENT_ID ?? "1"),
  TEST_APPROVAL_TEMPLATE_ID: process.env.TEST_APPROVAL_TEMPLATE_ID ?? "",
} as const;
