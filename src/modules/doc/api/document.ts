import type { ApiClient } from "../../../api/client";
import type {
  DocCreateRequest,
  DocCreateResponse,
  DocDeleteRequest,
  DocDeleteResponse,
  DocGetInfoRequest,
  DocGetInfoResponse,
  DocRenameRequest,
  DocRenameResponse,
  DocShareRequest,
  DocShareResponse,
} from "./types";

export interface DocumentApi {
  createDoc(params: DocCreateRequest): Promise<DocCreateResponse>;
  renameDoc(params: DocRenameRequest): Promise<DocRenameResponse>;
  deleteDoc(params: DocDeleteRequest): Promise<DocDeleteResponse>;
  getDocInfo(params: DocGetInfoRequest): Promise<DocGetInfoResponse>;
  shareDoc(params: DocShareRequest): Promise<DocShareResponse>;
}

export function createDocumentApi(client: ApiClient): DocumentApi {
  return {
    createDoc: (params) => client.post<DocCreateResponse>("create_doc", params),
    renameDoc: (params) => client.post<DocRenameResponse>("rename_doc", params),
    deleteDoc: (params) => client.post<DocDeleteResponse>("del_doc", params),
    getDocInfo: (params) => client.post<DocGetInfoResponse>("get_doc_base_info", params),
    shareDoc: (params) => client.post<DocShareResponse>("doc_share", params),
  };
}
