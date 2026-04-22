import type { ApiClient } from "../../../api/client";
import type {
  DocGetPermissionRequest,
  DocGetPermissionResponse,
  DocSetJoinRuleRequest,
  DocSetJoinRuleResponse,
  DocSetMemberRequest,
  DocSetMemberResponse,
} from "./types";

export interface DocPermissionApi {
  getPermission(
    params: DocGetPermissionRequest,
  ): Promise<DocGetPermissionResponse>;
  setJoinRule(
    params: DocSetJoinRuleRequest,
  ): Promise<DocSetJoinRuleResponse>;
  setMember(params: DocSetMemberRequest): Promise<DocSetMemberResponse>;
  // T-E.45: setSecurity.
}

export function createDocPermissionApi(client: ApiClient): DocPermissionApi {
  return {
    getPermission: (params) =>
      client.post<DocGetPermissionResponse>("doc_get_auth", params),
    setJoinRule: (params) =>
      client.post<DocSetJoinRuleResponse>("mod_doc_join_rule", params),
    setMember: (params) =>
      client.post<DocSetMemberResponse>("mod_doc_member", params),
  };
}
