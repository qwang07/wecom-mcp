import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SpaceApi } from "../api/space";
import { wrapToolHandler } from "../errors";

export function registerSpaceTools(server: McpServer, api: SpaceApi): void {
  server.registerTool("wecom_space_create", {
    description: "Create a new WeCom Drive space",
    inputSchema: {
      space_name: z.string().describe("Space name"),
    },
  }, wrapToolHandler((args) => api.create(args)));

  server.registerTool("wecom_space_info", {
    description: "Get WeCom Drive space information including members and permissions",
    inputSchema: {
      spaceid: z.string().describe("Space ID"),
    },
  }, wrapToolHandler((args) => api.info(args)));

  server.registerTool("wecom_space_rename", {
    description: "Rename a WeCom Drive space",
    inputSchema: {
      spaceid: z.string().describe("Space ID"),
      space_name: z.string().describe("New space name"),
    },
  }, wrapToolHandler(
    (args) => api.rename(args),
    (_result, args) => `Space ${args.spaceid} renamed to "${args.space_name}"`,
  ));

  server.registerTool("wecom_space_dismiss", {
    description: "Delete/dismiss a WeCom Drive space (irreversible)",
    inputSchema: {
      spaceid: z.string().describe("Space ID to dismiss"),
    },
    annotations: {
      destructiveHint: true,
    },
  }, wrapToolHandler(
    (args) => api.dismiss(args),
    (_result, args) => `Space ${args.spaceid} dismissed successfully`,
  ));
}
