import type { ApiClient } from "../../../api/client";

export interface TemplateApi {
  // Populated by T-D.2 / T-D.3 / T-D.4.
  readonly _client: ApiClient;
}

export function createTemplateApi(client: ApiClient): TemplateApi {
  return { _client: client };
}
