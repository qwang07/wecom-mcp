import type { WeComBaseResponse } from "../../../api/types";
import type { DocType } from "../../../schemas/doc";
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

// Per-tool request/response shapes for T-E.7..T-E.46 will be added as each
// tool lands. Shared node/cell/form types live in src/schemas/{doc,smartsheet,form}.ts.
