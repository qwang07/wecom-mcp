import type { ApiClient } from "../../../api/client";
import type {
  DocUploadImageRequest,
  DocUploadImageResponse,
} from "./types";

export interface ImageApi {
  uploadImage(
    params: DocUploadImageRequest,
  ): Promise<DocUploadImageResponse>;
}

export function createImageApi(client: ApiClient): ImageApi {
  return {
    // Endpoint `image_upload` (not `upload_doc_image`) per spec §4.4 line 6030.
    uploadImage: (params) =>
      client.post<DocUploadImageResponse>("image_upload", params),
  };
}
