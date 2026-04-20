import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import type { DepartmentApi } from "../api/department";
import type { UserApi } from "../api/user";

export function registerContactTools(
  server: McpServer,
  departmentApi: DepartmentApi,
  _userApi: UserApi,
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
}
