import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { TokenManager } from "../../auth/token-manager";
import { createApiClient, DRIVE_BASE_URL } from "../../api/client";
import { createSpaceApi } from "./api/space";
import { createFileApi } from "./api/file";
import { createPermissionApi } from "./api/permission";
import { registerSpaceTools } from "./tools/space-tools";
import { registerFileTools } from "./tools/file-tools";
import { registerPermissionTools } from "./tools/permission-tools";
import { registerDriveResources } from "./resources";
import { registerDrivePrompts } from "./prompts";

export function registerDrive(
  server: McpServer,
  tokenManager: TokenManager,
  adminUserid?: string,
): void {
  const client = createApiClient(tokenManager, { baseUrl: DRIVE_BASE_URL });
  const spaceApi = createSpaceApi(client);
  const fileApi = createFileApi(client);
  const permissionApi = createPermissionApi(client);

  registerSpaceTools(server, spaceApi, adminUserid);
  registerFileTools(server, fileApi);
  registerPermissionTools(server, permissionApi);
  registerDriveResources(server, spaceApi, fileApi);
  registerDrivePrompts(server);
}
