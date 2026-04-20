import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SpaceApi } from "../api/space";
import { wrapToolHandler } from "../../../errors";

const spaceAuthInfoSchema = z.array(z.object({
  type: z.number().describe("1=member, 2=department"),
  userid: z.string().optional().describe("User ID (when type=1)"),
  departmentid: z.number().optional().describe("Department ID (when type=2)"),
  auth: z.number().describe("1=download only, 4=preview (pro only), 7=space admin (max 3, member only)"),
}));

export function registerSpaceTools(server: McpServer, api: SpaceApi, adminUserid?: string): void {
  server.registerTool("wecom_space_create", {
    description: "Create a new WeCom Drive space. The configured admin user is automatically added as space admin.",
    inputSchema: {
      space_name: z.string().describe("Space name"),
      auth_info: spaceAuthInfoSchema.optional().describe("Additional space members (optional)"),
    },
  }, wrapToolHandler((args) => {
    const authInfo = [...(args.auth_info ?? [])];
    if (adminUserid && !authInfo.some((a: { userid?: string }) => a.userid === adminUserid)) {
      authInfo.push({ type: 1, userid: adminUserid, auth: 7 });
    }
    return api.create({ space_name: args.space_name, auth_info: authInfo } as Parameters<typeof api.create>[0]);
  }));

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
