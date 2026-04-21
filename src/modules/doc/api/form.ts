import type { ApiClient } from "../../../api/client";

export interface FormApi {
  // Populated by T-E.37..41: create_form / modify_form / get_form_info /
  // get_form_statistic / get_form_answer.
  readonly _client: ApiClient;
}

export function createFormApi(client: ApiClient): FormApi {
  return { _client: client };
}
