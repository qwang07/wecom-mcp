#!/usr/bin/env bun
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config";
import { createTokenManager } from "./auth/token-manager";
import { createApiClient, DRIVE_BASE_URL } from "./api/client";
import { createSpaceApi } from "./api/space";
import { createFileApi } from "./api/file";
import { createPermissionApi } from "./api/permission";
import { registerAllTools } from "./tools/register";
import { registerAllResources } from "./resources/register";
import { registerAllPrompts } from "./prompts/register";

const config = loadConfig();
const tokenManager = createTokenManager(config);
const apiClient = createApiClient(tokenManager, { baseUrl: DRIVE_BASE_URL });
const spaceApi = createSpaceApi(apiClient);
const fileApi = createFileApi(apiClient);
const permissionApi = createPermissionApi(apiClient);

const server = new McpServer({
  name: "wecom-mcp",
  version: "0.2.0",
});

registerAllTools(server, spaceApi, fileApi, permissionApi, config.adminUserid);
registerAllResources(server, spaceApi, fileApi);
registerAllPrompts(server);

const transport = new StdioServerTransport();
await server.connect(transport);
