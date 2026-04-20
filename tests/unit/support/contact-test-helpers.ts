import type { DepartmentApi } from "../../../src/modules/contact/api/department";
import type { UserApi } from "../../../src/modules/contact/api/user";

const notMocked = async (): Promise<never> => {
  throw new Error("Contact API method not mocked for this test");
};
const unmocked = notMocked as unknown;

export function stubDepartmentApi(overrides: Partial<DepartmentApi>): DepartmentApi {
  return {
    listDepartments: unmocked as DepartmentApi["listDepartments"],
    ...overrides,
  };
}

export function stubUserApi(overrides: Partial<UserApi>): UserApi {
  return {
    listUsers: unmocked as UserApi["listUsers"],
    getUser: unmocked as UserApi["getUser"],
    ...overrides,
  };
}

// Re-export generic MCP introspection helpers (shared across modules).
export {
  getRegisteredTool,
  makeServer,
  type ToolView,
} from "./drive-test-helpers";
