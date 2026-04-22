import type { ApiClient } from "../../../api/client";
import type {
  DocCreateFormRequest,
  DocCreateFormResponse,
} from "./types";

export interface FormApi {
  createForm(params: DocCreateFormRequest): Promise<DocCreateFormResponse>;
  // T-E.38..41 (4 more form methods): modify_form / get_form_info /
  // get_form_statistic / get_form_answer.
}

export function createFormApi(client: ApiClient): FormApi {
  return {
    createForm: (params) =>
      client.post<DocCreateFormResponse>("create_form", params),
  };
}
