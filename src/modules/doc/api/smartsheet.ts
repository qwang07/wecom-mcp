import type { ApiClient } from "../../../api/client";
import type {
  SmartsheetAddSheetRequest,
  SmartsheetAddSheetResponse,
  SmartsheetDeleteSheetRequest,
  SmartsheetDeleteSheetResponse,
} from "./types";

export interface SmartsheetApi {
  addSheet(params: SmartsheetAddSheetRequest): Promise<SmartsheetAddSheetResponse>;
  deleteSheet(params: SmartsheetDeleteSheetRequest): Promise<SmartsheetDeleteSheetResponse>;
  // T-E.14..36 (23 more smartsheet methods) will add here.
}

export function createSmartsheetApi(client: ApiClient): SmartsheetApi {
  return {
    addSheet: (params) =>
      client.post<SmartsheetAddSheetResponse>("smartsheet/add_sheet", params),
    deleteSheet: (params) =>
      client.post<SmartsheetDeleteSheetResponse>("smartsheet/delete_sheet", params),
  };
}
