import type { ApiClient } from "../../../api/client";
import type {
  DocCreateFormRequest,
  DocCreateFormResponse,
  DocGetFormInfoRequest,
  DocGetFormInfoResponse,
  DocGetFormStatisticRequest,
  DocGetFormStatisticResponse,
  DocModifyFormRequest,
  DocModifyFormResponse,
} from "./types";

export interface FormApi {
  createForm(params: DocCreateFormRequest): Promise<DocCreateFormResponse>;
  modifyForm(params: DocModifyFormRequest): Promise<DocModifyFormResponse>;
  getFormInfo(params: DocGetFormInfoRequest): Promise<DocGetFormInfoResponse>;
  getFormStatistic(
    params: DocGetFormStatisticRequest,
  ): Promise<DocGetFormStatisticResponse>;
  // T-E.41 (1 more form method): get_form_answer.
}

export function createFormApi(client: ApiClient): FormApi {
  return {
    createForm: (params) =>
      client.post<DocCreateFormResponse>("create_form", params),
    modifyForm: (params) =>
      client.post<DocModifyFormResponse>("modify_form", params),
    getFormInfo: (params) =>
      client.post<DocGetFormInfoResponse>("get_form_info", params),
    getFormStatistic: (params) =>
      client.post<DocGetFormStatisticResponse>("get_form_statistic", params),
  };
}
