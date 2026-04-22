import type { ApiClient } from "../../../api/client";
import type {
  SmartsheetAddFieldsRequest,
  SmartsheetAddFieldsResponse,
  SmartsheetDeleteFieldsRequest,
  SmartsheetDeleteFieldsResponse,
  SmartsheetUpdateFieldsRequest,
  SmartsheetUpdateFieldsResponse,
  SmartsheetGetFieldsRequest,
  SmartsheetGetFieldsResponse,
  SmartsheetAddRecordsRequest,
  SmartsheetAddRecordsResponse,
  SmartsheetDeleteRecordsRequest,
  SmartsheetDeleteRecordsResponse,
  SmartsheetUpdateRecordsRequest,
  SmartsheetUpdateRecordsResponse,
  SmartsheetGetRecordsRequest,
  SmartsheetGetRecordsResponse,
  SmartsheetAddFieldGroupRequest,
  SmartsheetAddFieldGroupResponse,
  SmartsheetDeleteFieldGroupsRequest,
  SmartsheetDeleteFieldGroupsResponse,
  SmartsheetUpdateFieldGroupRequest,
  SmartsheetUpdateFieldGroupResponse,
  SmartsheetGetFieldGroupsRequest,
  SmartsheetGetFieldGroupsResponse,
  SmartsheetContentPrivGetRequest,
  SmartsheetContentPrivGetResponse,
  SmartsheetContentPrivUpdateRequest,
  SmartsheetContentPrivUpdateResponse,
  SmartsheetContentPrivCreateRuleRequest,
  SmartsheetContentPrivCreateRuleResponse,
  SmartsheetContentPrivUpdateRuleMembersRequest,
  SmartsheetContentPrivUpdateRuleMembersResponse,
  SmartsheetContentPrivDeleteRuleRequest,
  SmartsheetContentPrivDeleteRuleResponse,
  SmartsheetAddSheetRequest,
  SmartsheetAddSheetResponse,
  SmartsheetAddViewRequest,
  SmartsheetAddViewResponse,
  SmartsheetDeleteSheetRequest,
  SmartsheetDeleteSheetResponse,
  SmartsheetDeleteViewsRequest,
  SmartsheetDeleteViewsResponse,
  SmartsheetGetSheetRequest,
  SmartsheetGetSheetResponse,
  SmartsheetGetViewsRequest,
  SmartsheetGetViewsResponse,
  SmartsheetUpdateSheetRequest,
  SmartsheetUpdateSheetResponse,
  SmartsheetUpdateViewRequest,
  SmartsheetUpdateViewResponse,
} from "./types";

export interface SmartsheetApi {
  addSheet(params: SmartsheetAddSheetRequest): Promise<SmartsheetAddSheetResponse>;
  deleteSheet(params: SmartsheetDeleteSheetRequest): Promise<SmartsheetDeleteSheetResponse>;
  updateSheet(params: SmartsheetUpdateSheetRequest): Promise<SmartsheetUpdateSheetResponse>;
  getSheet(params: SmartsheetGetSheetRequest): Promise<SmartsheetGetSheetResponse>;
  addView(params: SmartsheetAddViewRequest): Promise<SmartsheetAddViewResponse>;
  deleteViews(params: SmartsheetDeleteViewsRequest): Promise<SmartsheetDeleteViewsResponse>;
  updateView(params: SmartsheetUpdateViewRequest): Promise<SmartsheetUpdateViewResponse>;
  getViews(params: SmartsheetGetViewsRequest): Promise<SmartsheetGetViewsResponse>;
  addFields(params: SmartsheetAddFieldsRequest): Promise<SmartsheetAddFieldsResponse>;
  deleteFields(
    params: SmartsheetDeleteFieldsRequest,
  ): Promise<SmartsheetDeleteFieldsResponse>;
  updateFields(
    params: SmartsheetUpdateFieldsRequest,
  ): Promise<SmartsheetUpdateFieldsResponse>;
  getFields(params: SmartsheetGetFieldsRequest): Promise<SmartsheetGetFieldsResponse>;
  addRecords(
    params: SmartsheetAddRecordsRequest,
  ): Promise<SmartsheetAddRecordsResponse>;
  deleteRecords(
    params: SmartsheetDeleteRecordsRequest,
  ): Promise<SmartsheetDeleteRecordsResponse>;
  updateRecords(
    params: SmartsheetUpdateRecordsRequest,
  ): Promise<SmartsheetUpdateRecordsResponse>;
  getRecords(
    params: SmartsheetGetRecordsRequest,
  ): Promise<SmartsheetGetRecordsResponse>;
  addFieldGroup(
    params: SmartsheetAddFieldGroupRequest,
  ): Promise<SmartsheetAddFieldGroupResponse>;
  deleteFieldGroups(
    params: SmartsheetDeleteFieldGroupsRequest,
  ): Promise<SmartsheetDeleteFieldGroupsResponse>;
  updateFieldGroup(
    params: SmartsheetUpdateFieldGroupRequest,
  ): Promise<SmartsheetUpdateFieldGroupResponse>;
  getFieldGroups(
    params: SmartsheetGetFieldGroupsRequest,
  ): Promise<SmartsheetGetFieldGroupsResponse>;
  contentPrivGet(
    params: SmartsheetContentPrivGetRequest,
  ): Promise<SmartsheetContentPrivGetResponse>;
  contentPrivUpdate(
    params: SmartsheetContentPrivUpdateRequest,
  ): Promise<SmartsheetContentPrivUpdateResponse>;
  contentPrivCreateRule(
    params: SmartsheetContentPrivCreateRuleRequest,
  ): Promise<SmartsheetContentPrivCreateRuleResponse>;
  contentPrivUpdateRuleMembers(
    params: SmartsheetContentPrivUpdateRuleMembersRequest,
  ): Promise<SmartsheetContentPrivUpdateRuleMembersResponse>;
  contentPrivDeleteRule(
    params: SmartsheetContentPrivDeleteRuleRequest,
  ): Promise<SmartsheetContentPrivDeleteRuleResponse>;
  // Smartsheet 25-tool group complete (T-E.12..36).
}

export function createSmartsheetApi(client: ApiClient): SmartsheetApi {
  return {
    addSheet: (params) =>
      client.post<SmartsheetAddSheetResponse>("smartsheet/add_sheet", params),
    deleteSheet: (params) =>
      client.post<SmartsheetDeleteSheetResponse>("smartsheet/delete_sheet", params),
    updateSheet: (params) =>
      client.post<SmartsheetUpdateSheetResponse>("smartsheet/update_sheet", params),
    getSheet: (params) =>
      client.post<SmartsheetGetSheetResponse>("smartsheet/get_sheet", params),
    addView: (params) =>
      client.post<SmartsheetAddViewResponse>("smartsheet/add_view", params),
    deleteViews: (params) =>
      client.post<SmartsheetDeleteViewsResponse>("smartsheet/delete_views", params),
    updateView: (params) =>
      client.post<SmartsheetUpdateViewResponse>("smartsheet/update_view", params),
    getViews: (params) =>
      client.post<SmartsheetGetViewsResponse>("smartsheet/get_views", params),
    addFields: (params) =>
      client.post<SmartsheetAddFieldsResponse>("smartsheet/add_fields", params),
    deleteFields: (params) =>
      client.post<SmartsheetDeleteFieldsResponse>("smartsheet/delete_fields", params),
    updateFields: (params) =>
      client.post<SmartsheetUpdateFieldsResponse>("smartsheet/update_fields", params),
    getFields: (params) =>
      client.post<SmartsheetGetFieldsResponse>("smartsheet/get_fields", params),
    addRecords: (params) =>
      client.post<SmartsheetAddRecordsResponse>("smartsheet/add_records", params),
    deleteRecords: (params) =>
      client.post<SmartsheetDeleteRecordsResponse>("smartsheet/delete_records", params),
    updateRecords: (params) =>
      client.post<SmartsheetUpdateRecordsResponse>("smartsheet/update_records", params),
    getRecords: (params) =>
      client.post<SmartsheetGetRecordsResponse>("smartsheet/get_records", params),
    addFieldGroup: (params) =>
      client.post<SmartsheetAddFieldGroupResponse>("smartsheet/add_field_group", params),
    deleteFieldGroups: (params) =>
      client.post<SmartsheetDeleteFieldGroupsResponse>(
        "smartsheet/delete_field_groups",
        params,
      ),
    updateFieldGroup: (params) =>
      client.post<SmartsheetUpdateFieldGroupResponse>(
        "smartsheet/update_field_group",
        params,
      ),
    getFieldGroups: (params) =>
      client.post<SmartsheetGetFieldGroupsResponse>(
        "smartsheet/get_field_groups",
        params,
      ),
    contentPrivGet: (params) =>
      client.post<SmartsheetContentPrivGetResponse>(
        "smartsheet/content_priv/get_sheet_priv",
        params,
      ),
    contentPrivUpdate: (params) =>
      client.post<SmartsheetContentPrivUpdateResponse>(
        "smartsheet/content_priv/update_sheet_priv",
        params,
      ),
    contentPrivCreateRule: (params) =>
      client.post<SmartsheetContentPrivCreateRuleResponse>(
        "smartsheet/content_priv/create_rule",
        params,
      ),
    contentPrivUpdateRuleMembers: (params) =>
      client.post<SmartsheetContentPrivUpdateRuleMembersResponse>(
        "smartsheet/content_priv/mod_rule_member",
        params,
      ),
    contentPrivDeleteRule: (params) =>
      client.post<SmartsheetContentPrivDeleteRuleResponse>(
        "smartsheet/content_priv/delete_rule",
        params,
      ),
  };
}
