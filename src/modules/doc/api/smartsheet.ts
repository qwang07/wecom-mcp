import type { ApiClient } from "../../../api/client";
import type {
  SmartsheetAddSheetRequest,
  SmartsheetAddSheetResponse,
  SmartsheetDeleteSheetRequest,
  SmartsheetDeleteSheetResponse,
  SmartsheetUpdateSheetRequest,
  SmartsheetUpdateSheetResponse,
} from "./types";

export interface SmartsheetApi {
  addSheet(params: SmartsheetAddSheetRequest): Promise<SmartsheetAddSheetResponse>;
  deleteSheet(params: SmartsheetDeleteSheetRequest): Promise<SmartsheetDeleteSheetResponse>;
  updateSheet(params: SmartsheetUpdateSheetRequest): Promise<SmartsheetUpdateSheetResponse>;
  // T-E.15..36 (22 more smartsheet methods) will add here.
}

export function createSmartsheetApi(client: ApiClient): SmartsheetApi {
  return {
    addSheet: (params) =>
      client.post<SmartsheetAddSheetResponse>("smartsheet/add_sheet", params),
    deleteSheet: (params) =>
      client.post<SmartsheetDeleteSheetResponse>("smartsheet/delete_sheet", params),
    updateSheet: (params) =>
      client.post<SmartsheetUpdateSheetResponse>("smartsheet/update_sheet", params),
  };
}
