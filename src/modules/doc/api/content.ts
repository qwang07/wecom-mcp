import type { ApiClient } from "../../../api/client";
import type {
  DocEditContentRequest,
  DocEditContentResponse,
  DocGetContentRequest,
  DocGetContentResponse,
} from "./types";

export interface ContentApi {
  getContent(params: DocGetContentRequest): Promise<DocGetContentResponse>;
  editContent(params: DocEditContentRequest): Promise<DocEditContentResponse>;
  // T-E.9..11 sheet basic ops will add more methods here.
}

export function createContentApi(client: ApiClient): ContentApi {
  return {
    getContent: (params) =>
      client.post<DocGetContentResponse>("document/get", params),
    editContent: (params) =>
      client.post<DocEditContentResponse>("document/batch_update", params),
  };
}
