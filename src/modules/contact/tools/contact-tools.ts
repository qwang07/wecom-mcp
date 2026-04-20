import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import { stripUserListPrivacy } from "../../../util/privacy";
import type { DepartmentApi } from "../api/department";
import type { UserApi } from "../api/user";

export function registerContactTools(
  server: McpServer,
  departmentApi: DepartmentApi,
  userApi: UserApi,
): void {
  server.registerTool(
    "contact_list_departments",
    {
      description:
        "List a WeCom department and all its descendants (recursive tree). Omit `id` for the app's full visible organization tree. Response is a flat array; parent-child relationships are encoded via each entry's `parentid`. The enterprise root department has id=1 and parentid=0.",
      inputSchema: {
        id: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe(
            "Root department to traverse from (uint32). Omit for the full visible org tree.",
          ),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) => departmentApi.listDepartments({ id: args.id })),
  );

  server.registerTool(
    "contact_list_users",
    {
      description:
        "List direct members of a single WeCom department via user/list. Does NOT recurse into sub-departments — enumerate via contact_list_departments first if you need a subtree. Privacy-sensitive fields (mobile, email, avatar, etc.) are stripped from the response.",
      inputSchema: {
        department_id: z
          .number()
          .int()
          .positive()
          .describe("Department ID (uint32, positive). Must be within the app's visible scope."),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler(async (args) => {
      const raw = await userApi.listUsers({ department_id: args.department_id });
      return {
        ...raw,
        userlist: stripUserListPrivacy(raw.userlist),
      };
    }),
  );
}
