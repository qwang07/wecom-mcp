import type { ApiClient } from "../../../api/client";

export interface ApprovalApi {
  // Populated by T-D.5 / T-D.6 / T-D.7.
  readonly _client: ApiClient;
}

export function createApprovalApi(client: ApiClient): ApprovalApi {
  return { _client: client };
}
