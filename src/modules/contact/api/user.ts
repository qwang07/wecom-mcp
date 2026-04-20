import type { ApiClient } from "../../../api/client";

export interface UserApi {
  // Populated by T-C.3 / T-C.4.
  readonly _client: ApiClient;
}

export function createUserApi(client: ApiClient): UserApi {
  return { _client: client };
}
