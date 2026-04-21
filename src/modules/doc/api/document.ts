import type { ApiClient } from "../../../api/client";

export interface DocumentApi {
  // Populated by T-E.2..6: create / rename / delete / get_info / share.
  readonly _client: ApiClient;
}

export function createDocumentApi(client: ApiClient): DocumentApi {
  return { _client: client };
}
