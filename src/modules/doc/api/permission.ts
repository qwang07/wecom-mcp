import type { ApiClient } from "../../../api/client";

export interface DocPermissionApi {
  // Populated by T-E.42..45: get_permission / set_join_rule / set_member / set_security.
  readonly _client: ApiClient;
}

export function createDocPermissionApi(client: ApiClient): DocPermissionApi {
  return { _client: client };
}
