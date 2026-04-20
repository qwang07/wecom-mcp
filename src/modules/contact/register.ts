import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CONTACT_BASE_URL, createApiClient } from "../../api/client";
import type { TokenManager } from "../../auth/token-manager";
import { createDepartmentApi } from "./api/department";
import { createUserApi } from "./api/user";
import { registerContactTools } from "./tools/contact-tools";

export function registerContact(server: McpServer, tokenManager: TokenManager): void {
  const client = createApiClient(tokenManager, { baseUrl: CONTACT_BASE_URL });
  const departmentApi = createDepartmentApi(client);
  const userApi = createUserApi(client);
  registerContactTools(server, departmentApi, userApi);
}
