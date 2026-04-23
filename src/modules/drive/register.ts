import { homedir } from "node:os";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { TokenManager } from "../../auth/token-manager";
import { createApiClient, DRIVE_BASE_URL } from "../../api/client";
import { createSpaceApi } from "./api/space";
import { createFileApi } from "./api/file";
import { createPermissionApi } from "./api/permission";
import { createSpaceCache, type SpaceCache } from "./cache";
import { registerSpaceTools } from "./tools/space-tools";
import { registerFileTools } from "./tools/file-tools";
import { registerPermissionTools } from "./tools/permission-tools";
import { registerDriveResources } from "./resources";
import { registerDrivePrompts } from "./prompts";

/**
 * Drive module entry point.
 *
 * @param server        — MCP server to register tools + resources on
 * @param tokenManager  — shared access-token manager
 * @param corpId        — WeCom corp id; used to scope the space cache directory
 * @param adminUserid   — auto-injected as admin when calling drive_create_space
 * @param options.cacheDir    — override default ~/.wecom-mcp/ cache dir (tests use tmpdir)
 * @param options.spaceCache  — override the SpaceCache implementation entirely
 */
export function registerDrive(
  server: McpServer,
  tokenManager: TokenManager,
  corpId: string,
  adminUserid?: string,
  options: { cacheDir?: string; spaceCache?: SpaceCache } = {},
): void {
  const client = createApiClient(tokenManager, { baseUrl: DRIVE_BASE_URL });
  const spaceApi = createSpaceApi(client);
  const fileApi = createFileApi(client);
  const permissionApi = createPermissionApi(client);
  const spaceCache =
    options.spaceCache ??
    createSpaceCache({
      corpId,
      cacheDir: options.cacheDir ?? join(homedir(), ".wecom-mcp"),
    });

  registerSpaceTools(server, spaceApi, spaceCache, adminUserid);
  registerFileTools(server, fileApi);
  registerPermissionTools(server, permissionApi);
  registerDriveResources(server, spaceApi, fileApi, spaceCache);
  registerDrivePrompts(server);
}
