import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SpaceApi } from "../api/space";
import type { FileApi } from "../api/file";
import type { PermissionApi } from "../api/permission";
import { registerSpaceTools } from "./space-tools";
import { registerFileTools } from "./file-tools";
import { registerPermissionTools } from "./permission-tools";

export function registerAllTools(
  server: McpServer,
  spaceApi: SpaceApi,
  fileApi: FileApi,
  permissionApi: PermissionApi,
  adminUserid?: string,
): void {
  registerSpaceTools(server, spaceApi, adminUserid);
  registerFileTools(server, fileApi);
  registerPermissionTools(server, permissionApi);
}
