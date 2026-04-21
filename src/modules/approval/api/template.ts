import type { ApiClient } from "../../../api/client";
import type {
  CreateTemplateRequest,
  CreateTemplateResponse,
  GetTemplateRequest,
  GetTemplateResponse,
  UpdateTemplateRequest,
  UpdateTemplateResponse,
} from "./types";

export interface TemplateApi {
  createTemplate(params: CreateTemplateRequest): Promise<CreateTemplateResponse>;
  updateTemplate(params: UpdateTemplateRequest): Promise<UpdateTemplateResponse>;
  getTemplateDetail(params: GetTemplateRequest): Promise<GetTemplateResponse>;
}

export function createTemplateApi(client: ApiClient): TemplateApi {
  return {
    createTemplate: (params) =>
      client.post<CreateTemplateResponse>("approval/create_template", params),
    updateTemplate: (params) =>
      client.post<UpdateTemplateResponse>("approval/update_template", params),
    getTemplateDetail: (params) =>
      client.post<GetTemplateResponse>("gettemplatedetail", params),
  };
}
