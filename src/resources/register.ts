import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SpaceApi } from "../api/space";
import type { FileApi } from "../api/file";
import { registerDriveResources } from "./drive-resources";

export function registerAllResources(
  server: McpServer,
  spaceApi: SpaceApi,
  fileApi: FileApi,
): void {
  registerDriveResources(server, spaceApi, fileApi);
}
