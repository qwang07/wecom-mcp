import type { WeComBaseResponse } from "../../../api/types";
import type {
  DocNodeType,
  DocType,
  SheetUpdateRequest,
  UpdateRequest,
} from "../../../schemas/doc";
import type {
  AddField,
  AddRecord,
  CellValueKeyType,
  CommonRecord,
  ContentRuleType,
  UpdateField,
  ViewType,
} from "../../../schemas/smartsheet";
export type { WeComBaseResponse };

// ============================================================================
// doc_create (T-E.2)
// ============================================================================

export interface DocCreateRequest {
  spaceid?: string;
  fatherid?: string;
  doc_type: DocType;
  doc_name: string;
  admin_users?: string[];
}

export interface DocCreateResponse extends WeComBaseResponse {
  url: string;
  docid: string;
}

// ============================================================================
// doc_rename (T-E.3)
// ============================================================================

export interface DocRenameRequest {
  docid?: string;
  formid?: string;
  new_name: string;
}

export type DocRenameResponse = WeComBaseResponse;

// ============================================================================
// doc_delete (T-E.4)
// ============================================================================

export interface DocDeleteRequest {
  docid?: string;
  formid?: string;
}

export type DocDeleteResponse = WeComBaseResponse;

// ============================================================================
// doc_get_info (T-E.5) — docid ONLY (NOT formid); use doc_get_form_info for forms
// ============================================================================

export interface DocGetInfoRequest {
  docid: string;
}

export interface DocBaseInfo {
  docid: string;
  doc_name: string;
  create_time: number;
  modify_time: number;
  doc_type: DocType;
}

export interface DocGetInfoResponse extends WeComBaseResponse {
  doc_base_info: DocBaseInfo;
}

// ============================================================================
// doc_share (T-E.6) — XOR(docid, formid); returns share_url (singular, matches
// drive_file_share; contrasts drive_space_share's space_share_url)
// ============================================================================

export interface DocShareRequest {
  docid?: string;
  formid?: string;
}

export interface DocShareResponse extends WeComBaseResponse {
  share_url: string;
}

// ============================================================================
// doc_get_content (T-E.7) — preflight for doc_edit_content; returns version + tree
// ============================================================================

export interface DocGetContentRequest {
  docid: string;
}

// Doc content tree node — recursive. Property shape is a oneof determined by
// `type` and is opaque to MCP (spec §4.4 line 3039); passthrough preserves
// all node-property subtrees (SectionProperty/ParagraphProperty/RunProperty
// /TableProperty/TableRowProperty/TableCellProperty/DrawingProperty).
export interface DocNode {
  begin: number;
  end: number;
  type: DocNodeType;
  property?: Record<string, unknown>;
  children?: DocNode[];
  text?: string;
}

export interface DocGetContentResponse extends WeComBaseResponse {
  version: number;
  document: DocNode;
}

// ============================================================================
// doc_edit_content (T-E.8) — atomic batch of up to 30 operations
// ============================================================================

export interface DocEditContentRequest {
  docid: string;
  version?: number;
  requests: UpdateRequest[];
}

export type DocEditContentResponse = WeComBaseResponse;

// ============================================================================
// doc_get_sheet_properties (T-E.9) — preflight for doc_edit_sheet
// ============================================================================

export interface DocGetSheetPropertiesRequest {
  docid: string;
}

export interface SheetProperties {
  sheet_id: string;
  title: string;
  row_count: number;
  column_count: number;
}

export interface DocGetSheetPropertiesResponse extends WeComBaseResponse {
  properties: SheetProperties[];
}

// ============================================================================
// doc_get_sheet_range_data (T-E.10) — GridData shape is shared with T-E.11
// doc_edit_sheet's UpdateRangeRequest on the write path.
// ============================================================================

export interface DocGetSheetRangeDataRequest {
  docid: string;
  sheet_id: string;
  range: string;
}

export interface Color {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

export interface TextFormat {
  font?: string;
  font_size?: number;
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  underline?: boolean;
  color?: Color;
}

export interface CellFormat {
  text_format?: TextFormat;
}

export interface SheetLink {
  url: string;
  text: string;
}

// CellValue oneof (text | link) — spec notes "暂时只支持" so future variants
// may appear; consumers should expect additive evolution.
export type SheetCellValue = { text: string } | { link: SheetLink };

export interface CellData {
  cell_value?: SheetCellValue;
  cell_format?: CellFormat;
}

export interface RowData {
  values: CellData[];
}

export interface GridData {
  start_row: number;
  start_column: number;
  rows: RowData[];
}

export interface DocGetSheetRangeDataResponse extends WeComBaseResponse {
  data: { result: GridData };
}

// ============================================================================
// doc_edit_sheet (T-E.11) — non-atomic batch (up to 5 operations per call).
// Partial success semantics: on first failure, execution STOPS but already-
// applied operations are NOT rolled back. Handler surfaces the parallel
// data.responses[] (may be shorter than data on error) so LLM can recover.
// ============================================================================

export interface DocEditSheetRequest {
  docid: string;
  requests: SheetUpdateRequest[];
}

// Each SheetUpdateResponse is oneof, shape depends on the matched request
// variant. We type it as a passthrough record to keep the type surface small
// while preserving raw response fields for the LLM.
export type SheetUpdateResponse = Record<string, unknown>;

export interface DocEditSheetResponse extends WeComBaseResponse {
  data?: { responses?: SheetUpdateResponse[] };
}

// ============================================================================
// Smartsheet shared shapes (T-E.12..T-E.36)
// SmartSheetProperties is distinct from spreadsheet SheetProperties: no
// row/column counts, has `index` (tab position) instead since smartsheet
// uses records + fields not a cell grid. sheet_id is a 6-char random ID
// generated at add_sheet time; persist it for all downstream smartsheet ops.
// ============================================================================

export interface SmartSheetProperties {
  sheet_id: string;
  title: string;
  index: number;
}

// ============================================================================
// doc_smartsheet_add_sheet (T-E.12)
// ============================================================================

export interface SmartsheetAddSheetRequest {
  docid: string;
  properties?: {
    title?: string;
    index?: number;
  };
}

export interface SmartsheetAddSheetResponse extends WeComBaseResponse {
  properties: SmartSheetProperties;
}

// ============================================================================
// doc_smartsheet_delete_sheet (T-E.13) — irreversible, cascades (views/fields/records)
// ============================================================================

export interface SmartsheetDeleteSheetRequest {
  docid: string;
  sheet_id: string;
}

export type SmartsheetDeleteSheetResponse = WeComBaseResponse;

// ============================================================================
// doc_smartsheet_update_sheet (T-E.14) — only title modifiable here
// ============================================================================

export interface SmartsheetUpdateSheetRequest {
  docid: string;
  properties: {
    sheet_id: string;
    title?: string;
  };
}

export type SmartsheetUpdateSheetResponse = WeComBaseResponse;

// ============================================================================
// doc_smartsheet_get_sheet (T-E.15) — lists sub-sheets (batch despite singular endpoint name)
// ============================================================================

// SmartSheetType is kept lenient at the TS layer — the tool handler does NOT
// zod-validate the response, so forward-compat tolerates new sheet kinds
// without a schema rev (spec §3.7 / line 3996).
export type SmartSheetType = "smartsheet" | "dashboard" | "external" | (string & {});

// Distinct from SmartSheetProperties: no `index`; adds is_visible + type.
export interface SmartSheetListItem {
  sheet_id: string;
  title: string;
  is_visible: boolean;
  type: SmartSheetType;
}

export interface SmartsheetGetSheetRequest {
  docid: string;
  sheet_id?: string;
  need_all_type_sheet?: boolean;
}

export interface SmartsheetGetSheetResponse extends WeComBaseResponse {
  sheet_list: SmartSheetListItem[];
}

// ============================================================================
// Smartsheet View shared shapes (T-E.16..19)
// ============================================================================

export interface GanttViewProperty {
  start_date_field_id: string;
  end_date_field_id: string;
}
export type CalendarViewProperty = GanttViewProperty;

// ViewProperty is the read-side/update-side property; shape depends on view
// type. Passthrough at the type layer since it may carry many nested options
// (filters, sorts, colors) that are opaque to the MCP layer.
export interface SmartSheetView {
  view_id: string;
  view_title: string;
  view_type: ViewType;
  property?: Record<string, unknown>;
}

// ============================================================================
// doc_smartsheet_add_view (T-E.16)
// ============================================================================

export interface SmartsheetAddViewRequest {
  docid: string;
  sheet_id: string;
  view_title: string;
  view_type: ViewType;
  property_gantt?: GanttViewProperty;
  property_calendar?: CalendarViewProperty;
}

export interface SmartsheetAddViewResponse extends WeComBaseResponse {
  view: SmartSheetView;
}

// ============================================================================
// doc_smartsheet_delete_views (T-E.17) — plural endpoint; batch of view IDs
// ============================================================================

export interface SmartsheetDeleteViewsRequest {
  docid: string;
  sheet_id: string;
  view_ids: string[];
}

export type SmartsheetDeleteViewsResponse = WeComBaseResponse;

// ============================================================================
// doc_smartsheet_update_view (T-E.18) — PATCH semantics; property is opaque
// passthrough (sort/filter/group/color-config subtrees defined server-side,
// spec §4.4 ViewProperty intentionally left to WeCom's canonical docs).
// ============================================================================

export interface SmartsheetUpdateViewRequest {
  docid: string;
  sheet_id: string;
  view_id: string;
  view_title?: string;
  property?: Record<string, unknown>;
}

export interface SmartsheetUpdateViewResponse extends WeComBaseResponse {
  view: SmartSheetView;
}

// ============================================================================
// doc_smartsheet_get_views (T-E.19) — offset-paginated list with optional filter
// ============================================================================

export interface SmartsheetGetViewsRequest {
  docid: string;
  sheet_id: string;
  view_ids?: string[];
  offset?: number;
  limit?: number;
}

export interface SmartsheetGetViewsResponse extends WeComBaseResponse {
  total: number;
  has_more: boolean;
  next: number;
  views: SmartSheetView[];
}

// ============================================================================
// Smartsheet Field shared shapes (T-E.20..23)
// Field = field_id + field_title + field_type (+ optional property_* subtree
// matching field_type per spec §4.4 mapping table). AddField is write-side
// (no field_id). property_* is passthrough at the MCP layer.
// ============================================================================

export interface SmartSheetField {
  field_id: string;
  field_title: string;
  field_type: string;
  [key: `property_${string}`]: unknown;
}

// ============================================================================
// doc_smartsheet_add_fields (T-E.20)
// ============================================================================

export interface SmartsheetAddFieldsRequest {
  docid: string;
  sheet_id: string;
  fields: AddField[];
}

export interface SmartsheetAddFieldsResponse extends WeComBaseResponse {
  fields: SmartSheetField[];
}

// ============================================================================
// doc_smartsheet_delete_fields (T-E.21) — cascades cell data across all records
// ============================================================================

export interface SmartsheetDeleteFieldsRequest {
  docid: string;
  sheet_id: string;
  field_ids: string[];
}

export type SmartsheetDeleteFieldsResponse = WeComBaseResponse;

// ============================================================================
// doc_smartsheet_update_fields (T-E.22) — batch PATCH; field_type immutable
// ============================================================================

export interface SmartsheetUpdateFieldsRequest {
  docid: string;
  sheet_id: string;
  fields: UpdateField[];
}

export interface SmartsheetUpdateFieldsResponse extends WeComBaseResponse {
  fields: SmartSheetField[];
}

// ============================================================================
// doc_smartsheet_get_fields (T-E.23) — offset pagination WITHOUT has_more/next
// (compute next page as offset + fields.length < total per spec L4626)
// ============================================================================

export interface SmartsheetGetFieldsRequest {
  docid: string;
  sheet_id: string;
  view_id?: string;
  field_ids?: string[];
  field_titles?: string[];
  offset?: number;
  limit?: number;
}

export interface SmartsheetGetFieldsResponse extends WeComBaseResponse {
  total: number;
  fields: SmartSheetField[];
}

// ============================================================================
// doc_smartsheet_add_records (T-E.24) — batch insert; CellValue construction
// threaded from doc_smartsheet_get_fields (preflight required)
// ============================================================================

export interface SmartsheetAddRecordsRequest {
  docid: string;
  sheet_id: string;
  key_type?: CellValueKeyType;
  records: AddRecord[];
}

export interface SmartsheetAddRecordsResponse extends WeComBaseResponse {
  records: CommonRecord[];
}

// ============================================================================
// doc_smartsheet_delete_records (T-E.25)
// ============================================================================

export interface SmartsheetDeleteRecordsRequest {
  docid: string;
  sheet_id: string;
  record_ids: string[];
}

export type SmartsheetDeleteRecordsResponse = WeComBaseResponse;

// ============================================================================
// doc_smartsheet_update_records (T-E.26) — UpdateRecord ≡ CommonRecord;
// partial-update per record (omitted fields retained)
// ============================================================================

export interface SmartsheetUpdateRecordsRequest {
  docid: string;
  sheet_id: string;
  key_type?: CellValueKeyType;
  records: CommonRecord[];
}

export interface SmartsheetUpdateRecordsResponse extends WeComBaseResponse {
  records: CommonRecord[];
}

// ============================================================================
// doc_smartsheet_get_records (T-E.27) — rich query: sort/filter_spec mutex;
// column-select bound to key_type; FullRecord response with timestamps.
// sort/filter_spec/RecordSort/FilterSpec subtrees are passthrough at MCP
// layer (nested ViewProperty shapes opaque per spec).
// ============================================================================

// FullRecord — read-side row shape with metadata. Distinct from CommonRecord
// (write-side returns) by adding create_time/update_time/creator_user_id/
// modifier_user_id. WeCom may add additional read-only metadata fields
// (e.g. last_modify_time per future spec versions); consumers should treat
// the type as forward-compat at the value level — the surface here lists
// the documented spec §4.4 line 4786 fields explicitly so type narrowing
// works for callers without losing inference.
export interface FullRecord extends CommonRecord {
  create_time?: string;
  update_time?: string;
  creator_user_id?: string;
  modifier_user_id?: string;
}

export interface SmartsheetGetRecordsRequest {
  docid: string;
  sheet_id: string;
  view_id?: string;
  record_ids?: string[];
  key_type?: CellValueKeyType;
  field_titles?: string[];
  field_ids?: string[];
  sort?: Record<string, unknown>[];
  offset?: number;
  limit?: number;
  ver?: number;
  filter_spec?: Record<string, unknown>;
}

export interface SmartsheetGetRecordsResponse extends WeComBaseResponse {
  total: number;
  has_more: boolean;
  next: number;
  records: FullRecord[];
  ver: number;
}

// ============================================================================
// Smartsheet Field Group shared shapes (T-E.28..31)
// FieldGroup organizes fields into named collections within a sheet.
// Constraints: ≤150 groups/sheet, ≤150 fields/group, exclusive membership
// (a field belongs to at most ONE group at a time).
// ============================================================================

export interface FieldGroupMember {
  field_id: string;
}

export interface FieldGroup {
  field_group_id: string;
  name: string;
  children: FieldGroupMember[];
}

// ============================================================================
// doc_smartsheet_add_field_group (T-E.28)
// ============================================================================

export interface SmartsheetAddFieldGroupRequest {
  docid: string;
  sheet_id: string;
  name: string;
  children?: FieldGroupMember[];
}

export interface SmartsheetAddFieldGroupResponse extends WeComBaseResponse {
  field_group: FieldGroup;
}

// ============================================================================
// doc_smartsheet_delete_field_groups (T-E.29) — fields inside survive ungrouped
// ============================================================================

export interface SmartsheetDeleteFieldGroupsRequest {
  docid: string;
  sheet_id: string;
  field_group_ids: string[];
}

export type SmartsheetDeleteFieldGroupsResponse = WeComBaseResponse;

// ============================================================================
// doc_smartsheet_update_field_group (T-E.30) — singular update; PATCH
// semantics on name; children is full replacement (not delta) when provided
// ============================================================================

export interface SmartsheetUpdateFieldGroupRequest {
  docid: string;
  sheet_id: string;
  field_group_id: string;
  name?: string;
  children?: FieldGroupMember[];
}

export interface SmartsheetUpdateFieldGroupResponse extends WeComBaseResponse {
  field_group: FieldGroup;
}

// ============================================================================
// doc_smartsheet_get_field_groups (T-E.31) — paginated, no filters
// ============================================================================

export interface SmartsheetGetFieldGroupsRequest {
  docid: string;
  sheet_id: string;
  offset?: number;
  limit?: number;
}

export interface SmartsheetGetFieldGroupsResponse extends WeComBaseResponse {
  total: number;
  has_more: boolean;
  next: number;
  field_groups: FieldGroup[];
}

// ============================================================================
// Smartsheet Content Permission shared shapes (T-E.32..36)
// ContentRule = a content-permission rule. type=1 is the unique all-member
// rule (no rule_id, no name), type=2 is a named extra rule keyed by rule_id.
// SheetContentPriv / FieldRule / RecordPriv subtrees are intentionally
// passthrough at the MCP layer — these are deeply nested with conditional
// requireds (priv=2/3 -> record_priv required etc.) and the spec keeps them
// open for forward-compat. WeCom validates server-side.
// ============================================================================

export interface ContentRule {
  rule_id?: number;
  type: ContentRuleType;
  name?: string;
  priv_list: Record<string, unknown>[];
}

// ============================================================================
// doc_smartsheet_content_priv_get (T-E.32)
// ============================================================================

export interface SmartsheetContentPrivGetRequest {
  docid: string;
  type: ContentRuleType;
  rule_id_list?: number[];
}

export interface SmartsheetContentPrivGetResponse extends WeComBaseResponse {
  rule_list: ContentRule[];
}

// ============================================================================
// doc_smartsheet_content_priv_update (T-E.33) — set per-sheet privilege config
// ============================================================================

export interface SmartsheetContentPrivUpdateRequest {
  docid: string;
  type: ContentRuleType;
  rule_id?: number;
  name?: string;
  priv_list?: Record<string, unknown>[];
}

export type SmartsheetContentPrivUpdateResponse = WeComBaseResponse;

// ============================================================================
// doc_smartsheet_content_priv_create_rule (T-E.34) — bootstrap empty extra rule
// ============================================================================

export interface SmartsheetContentPrivCreateRuleRequest {
  docid: string;
  name: string;
}

export interface SmartsheetContentPrivCreateRuleResponse extends WeComBaseResponse {
  rule_id: number;
}

// ============================================================================
// doc_smartsheet_content_priv_update_rule_members (T-E.35)
// At-least-one of add_member_range/del_member_range; per-rule cap 50 members.
// ============================================================================

export interface SmartsheetContentPrivUpdateRuleMembersRequest {
  docid: string;
  rule_id: number;
  add_member_range?: { userid_list?: string[] };
  del_member_range?: { userid_list?: string[] };
}

export type SmartsheetContentPrivUpdateRuleMembersResponse = WeComBaseResponse;

// ============================================================================
// doc_smartsheet_content_priv_delete_rule (T-E.36) — batch delete extra rules
// only (cannot delete the all-member rule type=1)
// ============================================================================

export interface SmartsheetContentPrivDeleteRuleRequest {
  docid: string;
  rule_id_list: number[];
}

export type SmartsheetContentPrivDeleteRuleResponse = WeComBaseResponse;

// ============================================================================
// Form shared shapes (T-E.37..41)
// FormInfo carries form_title + form_question.items[] (<=200 questions, each
// is FormQuestionItem) + optional form_setting. Inner Question/FormSetting
// shapes live in src/schemas/form.ts (T-E.1) but full discriminated zod
// enforcement is deferred to caller — MCP handler treats form_info as
// passthrough Record at the wire layer to avoid triple-validating a deeply
// nested oneof structure WeCom validates server-side.
// ============================================================================

// ============================================================================
// doc_create_form (T-E.37) — formid distinct from docid (see ID taxonomy
// in spec §4.4 doc_rename note)
// ============================================================================

export interface DocCreateFormRequest {
  spaceid?: string;
  fatherid?: string;
  form_info: Record<string, unknown>;
}

export interface DocCreateFormResponse extends WeComBaseResponse {
  formid: string;
}

// ============================================================================
// doc_modify_form (T-E.38) — discriminated by oper (1=questions, 2=settings)
// form_info passthrough; oper-specific shape rules enforced server-side.
// ============================================================================

export interface DocModifyFormRequest {
  oper: 1 | 2;
  formid: string;
  form_info?: Record<string, unknown>;
}

export type DocModifyFormResponse = WeComBaseResponse;

// ============================================================================
// doc_get_form_info (T-E.39) — read-side FormInfoRead with formid + repeated_id
// + rule_ctime/rule_mtime in timed_repeat_info; passthrough
// ============================================================================

export interface DocGetFormInfoRequest {
  formid: string;
}

export interface DocGetFormInfoResponse extends WeComBaseResponse {
  form_info: Record<string, unknown>;
}

// ============================================================================
// doc_get_form_statistic (T-E.40) — submission stats with three req_type modes
// spec §4.4 lines 5557-5633
// ============================================================================

export type FormStatReqType = 1 | 2 | 3;

export interface DocGetFormStatisticRequest {
  repeated_id: string;
  req_type: FormStatReqType;
  // Required when req_type=2 (caller aligns via alignToDayStart/End §2.8.6).
  start_time?: number;
  end_time?: number;
  // Pagination (req_type=2|3). limit <= 10_000.
  limit?: number;
  cursor?: number;
}

/**
 * Submitted-user entry. For anonymous submissions, userid / tmp_external_userid
 * / user_name are ALL absent — only submit_time + answer_id remain.
 */
export interface FormSubmitUser {
  userid?: string;
  tmp_external_userid?: string;
  user_name?: string;
  submit_time: number;
  answer_id: number;
}

export interface FormUnfillUser {
  userid: string;
  user_name: string;
}

export interface DocGetFormStatisticResponse extends WeComBaseResponse {
  fill_cnt: number;
  fill_user_cnt: number;
  unfill_user_cnt: number;
  // req_type=2 only
  submit_users?: FormSubmitUser[];
  // req_type=3 only
  unfill_users?: FormUnfillUser[];
  // Pagination — populated only for req_type=2|3
  has_more?: boolean;
  cursor?: number;
}

// ============================================================================
// doc_get_form_answer (T-E.41) — fetch per-submission answer details
// spec §4.4 lines 5636-5751. Handler auto-chunks when answer_ids.length > 100
// (BATCH_LIMITS.getFormAnswer) and concatenates answer_list[] across calls.
// ============================================================================

export interface DocGetFormAnswerRequest {
  repeated_id: string;
  answer_ids: number[]; // <= 100 per API call; handler chunks larger inputs
}

export type FormAnswerStatus =
  | 1 // 正常 (normal)
  | 3; // 统计者移除或删除 (removed/deleted — callers skip or flag)

/**
 * Per-question answer — exactly ONE *_reply field populated per item, keyed
 * by the question's reply_type (caller knows from doc_get_form_info).
 * Passthrough at MCP layer for forward-compat with unknown reply_type variants.
 */
export type FormReplyItem = {
  question_id: number;
} & Record<string, unknown>;

/**
 * Single FormAnswer. Identity fields (userid / tmp_external_userid /
 * user_name) are ALL absent for anonymous submissions — only answer_id,
 * ctime, mtime, reply, and answer_status are guaranteed.
 */
export interface FormAnswer {
  answer_id: number;
  userid?: string;
  tmp_external_userid?: string;
  user_name?: string;
  ctime: number;
  mtime: number;
  reply: { items: FormReplyItem[] };
  answer_status: FormAnswerStatus;
}

export interface DocGetFormAnswerResponse extends WeComBaseResponse {
  answer: {
    answer_list: FormAnswer[];
  };
}

// ============================================================================
// Doc Permission shared shapes (T-E.42..45)
// spec §4.4 lines 5757-6020. Doc-side permission types are DISTINCT from
// Drive's (different enum values, different field names, supports external
// users via tmp_external_userid). Only app-own documents are accessible.
// ============================================================================

export type DocAuth = 1 | 2 | 7; // 1=readonly, 2=read-write, 7=admin
export type DocCorpAuth = 1 | 2; // 1=readonly, 2=read-write (access-rule enum)

export interface DocAccessRule {
  enable_corp_internal: boolean;
  corp_internal_auth: DocCorpAuth;
  enable_corp_external: boolean;
  corp_external_auth: DocCorpAuth;
  corp_internal_approve_only_by_admin: boolean;
  corp_external_approve_only_by_admin: boolean;
  ban_share_external: boolean;
}

/**
 * Watermark config — each field independently patchable via doc_set_security.
 * margin_type: 1 = 稀疏 (sparse), 2 = 紧密 (dense). text may be empty but always present.
 */
export interface DocWatermark {
  margin_type: 1 | 2;
  show_visitor_name: boolean;
  show_text: boolean;
  text: string;
}

export interface DocSecureSetting {
  enable_readonly_copy: boolean;
  /**
   * Visible on read (doc_get_permission) but NOT writable via doc_set_security —
   * admin-UI only. API-created docs default to disallowing readonly comments.
   */
  enable_readonly_comment: boolean;
  watermark: DocWatermark;
}

/**
 * Member list read entry. XOR userid / tmp_external_userid per entry.
 */
export interface DocMemberReadEntry {
  type: 1;
  auth: DocAuth;
  userid?: string;
  tmp_external_userid?: string;
}

export interface DocDeptAuthReadEntry {
  type: 2;
  departmentid: number;
  auth: DocCorpAuth;
}

// Write-side member entry (upsert) — same XOR, requires auth
export interface DocMemberUpdateEntry {
  type: 1;
  auth: DocAuth;
  userid?: string;
  tmp_external_userid?: string;
}

// Delete entry — no auth field
export interface DocMemberDeleteEntry {
  type: 1;
  userid?: string;
  tmp_external_userid?: string;
}

// ============================================================================
// doc_get_permission (T-E.42) — spec §4.4 lines 5831-5874
// docid only (no formid); Doc-side permission shape distinct from Drive
// ============================================================================

export interface DocGetPermissionRequest {
  docid: string;
}

export interface DocGetPermissionResponse extends WeComBaseResponse {
  access_rule: DocAccessRule;
  secure_setting: DocSecureSetting;
  doc_member_list: DocMemberReadEntry[];
  co_auth_list: DocDeptAuthReadEntry[];
}

// ============================================================================
// doc_set_join_rule (T-E.43) — spec §4.4 lines 5878-5926
// PATCH semantics (all access_rule fields optional); co_auth_list gated
// behind update_co_auth_list flag. Handler enforces two coupling constraints.
// ============================================================================

export interface DocSetJoinRuleRequest {
  docid: string;
  enable_corp_internal?: boolean;
  corp_internal_auth?: DocCorpAuth;
  enable_corp_external?: boolean;
  corp_external_auth?: DocCorpAuth;
  corp_internal_approve_only_by_admin?: boolean;
  corp_external_approve_only_by_admin?: boolean;
  ban_share_external?: boolean;
  update_co_auth_list?: boolean;
  co_auth_list?: DocDeptAuthReadEntry[];
}

export type DocSetJoinRuleResponse = WeComBaseResponse;

// ============================================================================
// doc_set_member (T-E.44) — spec §4.4 lines 5932-5981
// Batch add/del (each ≤ 100 = BATCH_LIMITS.docMemberUpdate). Per-entry XOR
// (userid / tmp_external_userid). Field name asymmetry: WRITE uses
// `file_member_list`, READ uses `doc_member_list`.
// ============================================================================

export interface DocSetMemberRequest {
  docid: string;
  update_file_member_list?: DocMemberUpdateEntry[];
  del_file_member_list?: DocMemberDeleteEntry[];
}

export type DocSetMemberResponse = WeComBaseResponse;

// ============================================================================
// doc_set_security (T-E.45) — spec §4.4 lines 5986-6022
// PATCH semantics (all fields optional); watermark sub-fields individually
// patchable. Endpoint path `mod_doc_safty_setting` preserves WeCom typo
// (safty not safety — do NOT auto-correct). enable_readonly_comment is
// visible via doc_get_permission but NOT writable here (admin-UI only).
// ============================================================================

export interface DocSetSecurityRequest {
  docid: string;
  enable_readonly_copy?: boolean;
  watermark?: Partial<DocWatermark>;
}

export type DocSetSecurityResponse = WeComBaseResponse;

// ============================================================================
// doc_upload_image (T-E.46) — spec §4.4 lines 6034-6054
// Endpoint path `image_upload` (NOT `upload_doc_image`). base64_content is
// the raw base64 payload WITHOUT any `data:image/...;base64,` URI prefix.
// Response height/width/size typed as number (WeCom's parameter table claims
// string but the JSON example shows integers — example is authoritative).
// ============================================================================

export interface DocUploadImageRequest {
  docid: string;
  base64_content: string;
}

export interface DocUploadImageResponse extends WeComBaseResponse {
  url: string;
  height: number;
  width: number;
  size: number;
}
