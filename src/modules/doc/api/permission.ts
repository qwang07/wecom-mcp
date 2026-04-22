import type { ApiClient } from "../../../api/client";
import type {
  DocGetPermissionRequest,
  DocGetPermissionResponse,
} from "./types";

export interface DocPermissionApi {
  getPermission(
    params: DocGetPermissionRequest,
  ): Promise<DocGetPermissionResponse>;
  // T-E.43..45: setJoinRule / setMember / setSecurity.
}

export function createDocPermissionApi(client: ApiClient): DocPermissionApi {
  return {
    getPermission: (params) =>
      client.post<DocGetPermissionResponse>("doc_get_auth", params),
  };
}
