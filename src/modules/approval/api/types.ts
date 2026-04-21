import type { WeComBaseResponse } from "../../../api/types";
import type {
  ApplyControlInstance,
  ApprovalDetail,
  ApprovalFilter,
  ControlDefinition,
  ProcessConfig,
  SummaryLine,
  TemplateControlDefinition,
} from "../../../schemas/approval";
import type { LangText } from "../../../schemas/common";

export type { WeComBaseResponse };

// --- approval_create_template ---

export interface CreateTemplateRequest {
  template_name: LangText[];
  template_content: { controls: ControlDefinition[] };
}

export interface CreateTemplateResponse extends WeComBaseResponse {
  template_id: string;
}

// --- approval_update_template ---

export interface UpdateTemplateRequest {
  template_id: string;
  template_name: LangText[];
  template_content: { controls: ControlDefinition[] };
}

export type UpdateTemplateResponse = WeComBaseResponse;

// --- approval_get_template ---

export interface GetTemplateRequest {
  template_id: string;
}

export interface TemplateDetail {
  template_names: LangText[];
  template_content: { controls: TemplateControlDefinition[] };
}

export interface GetTemplateResponse extends WeComBaseResponse {
  template_detail: TemplateDetail;
}

// --- approval_apply_event ---

export interface ApplyEventRequest {
  creator_userid: string;
  template_id: string;
  use_template_approver: 0 | 1;
  choose_department?: number;
  process?: ProcessConfig;
  apply_data: { contents: ApplyControlInstance[] };
  summary_list: SummaryLine[];
}

export interface ApplyEventResponse extends WeComBaseResponse {
  sp_no: string;
}

// --- approval_get_detail ---

export interface GetApprovalDetailRequest {
  sp_no: string;
}

export interface GetApprovalDetailResponse extends WeComBaseResponse {
  info: ApprovalDetail;
}

// --- approval_list_instances ---

export interface GetApprovalInfoRequest {
  starttime: string;
  endtime: string;
  new_cursor: string;
  size: number;
  filters?: ApprovalFilter[];
}

export interface GetApprovalInfoResponse extends WeComBaseResponse {
  sp_no_list: string[];
  new_next_cursor?: string;
}
