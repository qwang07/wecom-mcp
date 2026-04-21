import type { ApiClient } from "../../../api/client";
import type { DocCreateRequest, DocCreateResponse } from "./types";

export interface DocumentApi {
  createDoc(params: DocCreateRequest): Promise<DocCreateResponse>;
}

export function createDocumentApi(client: ApiClient): DocumentApi {
  return {
    createDoc: (params) => client.post<DocCreateResponse>("create_doc", params),
  };
}
