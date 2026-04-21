import type { ApiClient } from "../../../api/client";

export interface SmartsheetApi {
  // Populated by T-E.12..36: 25 smartsheet CRUD tools across
  // sheet / view / fields / records / field_group / content_priv groups.
  readonly _client: ApiClient;
}

export function createSmartsheetApi(client: ApiClient): SmartsheetApi {
  return { _client: client };
}
