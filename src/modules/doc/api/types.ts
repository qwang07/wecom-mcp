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

// Per-tool request/response shapes for T-E.3..T-E.46 will be added as each
// tool lands. Shared node/cell/form types live in src/schemas/{doc,smartsheet,form}.ts.
