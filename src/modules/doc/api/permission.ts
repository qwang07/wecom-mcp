import type { ApiClient } from "../../../api/client";
import type {
  DocGetPermissionRequest,
  DocGetPermissionResponse,
  DocSetJoinRuleRequest,
  DocSetJoinRuleResponse,
  DocSetMemberRequest,
  DocSetMemberResponse,
  DocSetSecurityRequest,
  DocSetSecurityResponse,
} from "./types";

export interface DocPermissionApi {
  getPermission(
    params: DocGetPermissionRequest,
  ): Promise<DocGetPermissionResponse>;
  setJoinRule(
    params: DocSetJoinRuleRequest,
  ): Promise<DocSetJoinRuleResponse>;
  setMember(params: DocSetMemberRequest): Promise<DocSetMemberResponse>;
  setSecurity(
    params: DocSetSecurityRequest,
  ): Promise<DocSetSecurityResponse>;
}

export function createDocPermissionApi(client: ApiClient): DocPermissionApi {
  return {
    getPermission: (params) =>
      client.post<DocGetPermissionResponse>("doc_get_auth", params),
    setJoinRule: (params) =>
      client.post<DocSetJoinRuleResponse>("mod_doc_join_rule", params),
    setMember: (params) =>
      client.post<DocSetMemberResponse>("mod_doc_member", params),
    // Endpoint path preserves WeCom typo `safty` (spec §4.4 line 6019) — do NOT correct.
    setSecurity: (params) =>
      client.post<DocSetSecurityResponse>("mod_doc_safty_setting", params),
  };
}
