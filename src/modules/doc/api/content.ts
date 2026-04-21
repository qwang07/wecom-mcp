import type { ApiClient } from "../../../api/client";

export interface ContentApi {
  // Populated by T-E.7 (doc_get_content), T-E.8 (doc_edit_content),
  // T-E.9..11 (sheet basic ops: get_sheet_properties / get_sheet_range_data / edit_sheet).
  readonly _client: ApiClient;
}

export function createContentApi(client: ApiClient): ContentApi {
  return { _client: client };
}
