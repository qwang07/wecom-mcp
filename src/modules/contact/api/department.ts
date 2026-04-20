import type { ApiClient } from "../../../api/client";
import type {
  ContactListDepartmentsRequest,
  ContactListDepartmentsResponse,
} from "./types";

export interface DepartmentApi {
  listDepartments(
    params: ContactListDepartmentsRequest,
  ): Promise<ContactListDepartmentsResponse>;
}

export function createDepartmentApi(client: ApiClient): DepartmentApi {
  return {
    listDepartments: (params) =>
      client.get<ContactListDepartmentsResponse>("department/list", {
        id: params.id,
      }),
  };
}
