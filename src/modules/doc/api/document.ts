import type { ApiClient } from "../../../api/client";
import type {
  DocCreateRequest,
  DocCreateResponse,
  DocDeleteRequest,
  DocDeleteResponse,
  DocRenameRequest,
  DocRenameResponse,
} from "./types";

export interface DocumentApi {
  createDoc(params: DocCreateRequest): Promise<DocCreateResponse>;
  renameDoc(params: DocRenameRequest): Promise<DocRenameResponse>;
  deleteDoc(params: DocDeleteRequest): Promise<DocDeleteResponse>;
}

export function createDocumentApi(client: ApiClient): DocumentApi {
  return {
    createDoc: (params) => client.post<DocCreateResponse>("create_doc", params),
    renameDoc: (params) => client.post<DocRenameResponse>("rename_doc", params),
    deleteDoc: (params) => client.post<DocDeleteResponse>("del_doc", params),
  };
}
