import type { ApiClient } from "../../../api/client";

export interface ImageApi {
  // Populated by T-E.46: doc_upload_image.
  readonly _client: ApiClient;
}

export function createImageApi(client: ApiClient): ImageApi {
  return { _client: client };
}
