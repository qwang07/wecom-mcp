import type { ApiClient } from "../../../api/client";
import type {
  DocEditContentRequest,
  DocEditContentResponse,
  DocGetContentRequest,
  DocGetContentResponse,
  DocGetSheetPropertiesRequest,
  DocGetSheetPropertiesResponse,
  DocGetSheetRangeDataRequest,
  DocGetSheetRangeDataResponse,
} from "./types";

export interface ContentApi {
  getContent(params: DocGetContentRequest): Promise<DocGetContentResponse>;
  editContent(params: DocEditContentRequest): Promise<DocEditContentResponse>;
  getSheetProperties(
    params: DocGetSheetPropertiesRequest,
  ): Promise<DocGetSheetPropertiesResponse>;
  getSheetRangeData(
    params: DocGetSheetRangeDataRequest,
  ): Promise<DocGetSheetRangeDataResponse>;
  // T-E.11 edit_sheet will add more methods here.
}

export function createContentApi(client: ApiClient): ContentApi {
  return {
    getContent: (params) =>
      client.post<DocGetContentResponse>("document/get", params),
    editContent: (params) =>
      client.post<DocEditContentResponse>("document/batch_update", params),
    getSheetProperties: (params) =>
      client.post<DocGetSheetPropertiesResponse>("spreadsheet/get_sheet_properties", params),
    getSheetRangeData: (params) =>
      client.post<DocGetSheetRangeDataResponse>("spreadsheet/get_sheet_range_data", params),
  };
}
