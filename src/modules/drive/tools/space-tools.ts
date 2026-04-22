import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SpaceApi } from "../api/space";
import { wrapToolHandler } from "../../../errors";
import { AuthInfoSchema } from "../../../schemas/auth";
import {
  AUTH_ALLOWED_SPACE_CREATE,
  validateAuthValue,
} from "../../../util/validators";

export function registerSpaceTools(
  server: McpServer,
  api: SpaceApi,
  adminUserid?: string,
): void {
  server.registerTool(
    "drive_create_space",
    {
      description:
        "Create a new WeCom Drive space. The configured admin user is auto-added as space admin (type=1, auth=7).",
      inputSchema: {
        space_name: z.string().min(1).describe("Space name"),
        auth_info: z
          .array(AuthInfoSchema)
          .optional()
          .describe(
            "Initial space members. type 1=user (userid), 2=department (departmentid). auth: 1=download, 4=preview (Pro only), 7=admin (max 3, member only)",
          ),
        space_sub_type: z
          .literal(0)
          .optional()
          .describe("0 = standard (currently the only supported value)"),
      },
    },
    wrapToolHandler((args) => {
      if (args.auth_info) {
        for (const entry of args.auth_info) {
          validateAuthValue(entry.auth, AUTH_ALLOWED_SPACE_CREATE, "drive_create_space");
        }
      }
      const authInfo = [...(args.auth_info ?? [])];
      if (adminUserid && !authInfo.some((a) => a.userid === adminUserid)) {
        authInfo.push({ type: 1, userid: adminUserid, auth: 7 });
      }
      return api.create({
        space_name: args.space_name,
        auth_info: authInfo.length > 0 ? authInfo : undefined,
        space_sub_type: args.space_sub_type,
      });
    }),
  );

  server.registerTool(
    "drive_get_space_info",
    {
      description:
        "Get WeCom Drive space info via the new_space_info endpoint. Returns members, permissions, and the full secure_setting object.",
      inputSchema: {
        spaceid: z.string().describe("Space ID"),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    wrapToolHandler((args) => api.info(args)),
  );

  server.registerTool(
    "drive_rename_space",
    {
      description: "Rename a WeCom Drive space",
      inputSchema: {
        spaceid: z.string().describe("Space ID"),
        space_name: z.string().min(1).describe("New space name"),
      },
    },
    wrapToolHandler(
      (args) => api.rename(args),
      (_result, args) => `Space ${args.spaceid} renamed to "${args.space_name}"`,
    ),
  );

  server.registerTool(
    "drive_dismiss_space",
    {
      description:
        "Delete/dismiss a WeCom Drive space. Irreversible — all files and membership data are removed.",
      inputSchema: {
        spaceid: z.string().describe("Space ID to dismiss"),
      },
      annotations: {
        destructiveHint: true,
      },
    },
    wrapToolHandler(
      (args) => api.dismiss(args),
      (_result, args) => `Space ${args.spaceid} dismissed successfully`,
    ),
  );
}
