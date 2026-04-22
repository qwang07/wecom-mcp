import type { ApiClient } from "../../../api/client";
import type {
  SmartsheetAddSheetRequest,
  SmartsheetAddSheetResponse,
} from "./types";

export interface SmartsheetApi {
  addSheet(params: SmartsheetAddSheetRequest): Promise<SmartsheetAddSheetResponse>;
  // T-E.13..36 (24 more smartsheet methods) will add here: delete_sheet /
  // update_sheet / get_sheet / add_view / delete_views / update_view /
  // get_views / add_fields / delete_fields / update_fields / get_fields /
  // add_records / delete_records / update_records / get_records /
  // add_field_group / delete_field_groups / update_field_group /
  // get_field_groups / content_priv (5 ops).
}

export function createSmartsheetApi(client: ApiClient): SmartsheetApi {
  return {
    addSheet: (params) =>
      client.post<SmartsheetAddSheetResponse>("smartsheet/add_sheet", params),
  };
}
