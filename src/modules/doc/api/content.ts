import type { ApiClient } from "../../../api/client";
import type {
  DocEditContentRequest,
  DocEditContentResponse,
  DocEditSheetRequest,
  DocEditSheetResponse,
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
  /**
   * Non-atomic batch — uses `postRaw` so partial-success payload flows through
   * on errcode !== 0 (spec §4.4 line 3606 "do not collapse to a simple
   * pass/fail"). Tool handler is responsible for inspecting errcode and
   * formatting partial_success for the LLM.
   */
  editSheet(params: DocEditSheetRequest): Promise<DocEditSheetResponse>;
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
    editSheet: (params) =>
      client.postRaw<DocEditSheetResponse>("spreadsheet/batch_update", params),
  };
}
