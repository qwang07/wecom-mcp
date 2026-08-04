#!/usr/bin/env bun
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER_VERSION, loadConfig } from "./config";
import { createTokenManager } from "./auth/token-manager";
import { registerApproval } from "./modules/approval/register";
import { registerContact } from "./modules/contact/register";
import { registerDoc } from "./modules/doc/register";
import { registerDrive } from "./modules/drive/register";

const config = loadConfig();
const tokenManager = createTokenManager(config);

const server = new McpServer({
  name: "wecom-mcp",
  version: SERVER_VERSION,
});

registerApproval(server, tokenManager, config.corpId);
registerContact(server, tokenManager);
registerDoc(server, tokenManager, config.corpId);
registerDrive(server, tokenManager, config.corpId, config.adminUserid);

const transport = new StdioServerTransport();
await server.connect(transport);
