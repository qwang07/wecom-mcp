import type { ApiClient } from "../../../api/client";
import type {
  DocCreateFormRequest,
  DocCreateFormResponse,
  DocGetFormInfoRequest,
  DocGetFormInfoResponse,
  DocModifyFormRequest,
  DocModifyFormResponse,
} from "./types";

export interface FormApi {
  createForm(params: DocCreateFormRequest): Promise<DocCreateFormResponse>;
  modifyForm(params: DocModifyFormRequest): Promise<DocModifyFormResponse>;
  getFormInfo(params: DocGetFormInfoRequest): Promise<DocGetFormInfoResponse>;
  // T-E.40..41 (2 more form methods): get_form_statistic / get_form_answer.
}

export function createFormApi(client: ApiClient): FormApi {
  return {
    createForm: (params) =>
      client.post<DocCreateFormResponse>("create_form", params),
    modifyForm: (params) =>
      client.post<DocModifyFormResponse>("modify_form", params),
    getFormInfo: (params) =>
      client.post<DocGetFormInfoResponse>("get_form_info", params),
  };
}
