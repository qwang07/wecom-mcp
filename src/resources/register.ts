import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ApiClient } from "../api/client";
import { createSpaceApi } from "../api/space";
import { createFileApi } from "../api/file";
import { registerDriveResources } from "./drive-resources";

export function registerAllResources(
  server: McpServer,
  client: ApiClient,
  defaultUserid: string
): void {
  const spaceApi = createSpaceApi(client);
  const fileApi = createFileApi(client);
  registerDriveResources(server, spaceApi, fileApi, defaultUserid);
}
