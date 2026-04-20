import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DepartmentApi } from "../api/department";
import type { UserApi } from "../api/user";

export function registerContactTools(
  _server: McpServer,
  _departmentApi: DepartmentApi,
  _userApi: UserApi,
): void {
  // Populated by T-C.2 / T-C.3 / T-C.4 with the 3 contact_* tool registrations.
}
