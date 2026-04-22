import type { ApiClient } from "../../../api/client";
import type {
  DocGetPermissionRequest,
  DocGetPermissionResponse,
  DocSetJoinRuleRequest,
  DocSetJoinRuleResponse,
} from "./types";

export interface DocPermissionApi {
  getPermission(
    params: DocGetPermissionRequest,
  ): Promise<DocGetPermissionResponse>;
  setJoinRule(
    params: DocSetJoinRuleRequest,
  ): Promise<DocSetJoinRuleResponse>;
  // T-E.44..45: setMember / setSecurity.
}

export function createDocPermissionApi(client: ApiClient): DocPermissionApi {
  return {
    getPermission: (params) =>
      client.post<DocGetPermissionResponse>("doc_get_auth", params),
    setJoinRule: (params) =>
      client.post<DocSetJoinRuleResponse>("mod_doc_join_rule", params),
  };
}
