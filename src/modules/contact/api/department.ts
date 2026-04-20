import type { ApiClient } from "../../../api/client";

export interface DepartmentApi {
  // Populated by T-C.2.
  readonly _client: ApiClient;
}

export function createDepartmentApi(client: ApiClient): DepartmentApi {
  return { _client: client };
}
