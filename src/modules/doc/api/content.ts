import type { ApiClient } from "../../../api/client";
import type {
  DocGetContentRequest,
  DocGetContentResponse,
} from "./types";

export interface ContentApi {
  getContent(params: DocGetContentRequest): Promise<DocGetContentResponse>;
  // T-E.8 doc_edit_content / T-E.9..11 sheet basic ops will add more methods here.
}

export function createContentApi(client: ApiClient): ContentApi {
  return {
    getContent: (params) =>
      client.post<DocGetContentResponse>("document/get", params),
  };
}
