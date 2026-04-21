import type { ApiClient } from "../../../api/client";
import type {
  DocEditContentRequest,
  DocEditContentResponse,
  DocGetContentRequest,
  DocGetContentResponse,
  DocGetSheetPropertiesRequest,
  DocGetSheetPropertiesResponse,
} from "./types";

export interface ContentApi {
  getContent(params: DocGetContentRequest): Promise<DocGetContentResponse>;
  editContent(params: DocEditContentRequest): Promise<DocEditContentResponse>;
  getSheetProperties(
    params: DocGetSheetPropertiesRequest,
  ): Promise<DocGetSheetPropertiesResponse>;
  // T-E.10..11 sheet range data + edit_sheet will add more methods here.
}

export function createContentApi(client: ApiClient): ContentApi {
  return {
    getContent: (params) =>
      client.post<DocGetContentResponse>("document/get", params),
    editContent: (params) =>
      client.post<DocEditContentResponse>("document/batch_update", params),
    getSheetProperties: (params) =>
      client.post<DocGetSheetPropertiesResponse>("spreadsheet/get_sheet_properties", params),
  };
}
