import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ApiClient } from "../api/client";
import { createSpaceApi } from "../api/space";
import { createFileApi } from "../api/file";
import { createPermissionApi } from "../api/permission";
import { registerSpaceTools } from "./space-tools";
import { registerFileTools } from "./file-tools";
import { registerPermissionTools } from "./permission-tools";

export function registerAllTools(server: McpServer, client: ApiClient): void {
  const spaceApi = createSpaceApi(client);
  const fileApi = createFileApi(client);
  const permissionApi = createPermissionApi(client);

  registerSpaceTools(server, spaceApi);
  registerFileTools(server, fileApi);
  registerPermissionTools(server, permissionApi);
}
