import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SpaceApi } from "../api/space";
import { formatMcpError } from "../errors";

export function registerSpaceTools(server: McpServer, api: SpaceApi): void {
  server.registerTool("wecom_space_create", {
    description: "Create a new WeCom Drive space",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      space_name: z.string().describe("Space name"),
    },
  }, async (args) => {
    try {
      const result = await api.create(args);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_space_info", {
    description: "Get WeCom Drive space information including members and permissions",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      spaceid: z.string().describe("Space ID"),
    },
  }, async (args) => {
    try {
      const result = await api.info(args);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_space_rename", {
    description: "Rename a WeCom Drive space",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      spaceid: z.string().describe("Space ID"),
      space_name: z.string().describe("New space name"),
    },
  }, async (args) => {
    try {
      await api.rename(args);
      return {
        content: [{ type: "text" as const, text: `Space ${args.spaceid} renamed to "${args.space_name}"` }],
      };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_space_dismiss", {
    description: "Delete/dismiss a WeCom Drive space (irreversible)",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      spaceid: z.string().describe("Space ID to dismiss"),
    },
    annotations: {
      destructiveHint: true,
    },
  }, async (args) => {
    try {
      await api.dismiss(args);
      return {
        content: [{ type: "text" as const, text: `Space ${args.spaceid} dismissed successfully` }],
      };
    } catch (err) {
      return formatMcpError(err);
    }
  });
}
