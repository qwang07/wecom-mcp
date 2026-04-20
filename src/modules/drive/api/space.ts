import type { ApiClient } from "../../../api/client";
import type {
  SpaceCreateRequest,
  SpaceCreateResponse,
  SpaceRenameRequest,
  SpaceDismissRequest,
  SpaceInfoRequest,
  SpaceInfoResponse,
  WeComBaseResponse,
} from "./types";

export interface SpaceApi {
  create(params: SpaceCreateRequest): Promise<SpaceCreateResponse>;
  info(params: SpaceInfoRequest): Promise<SpaceInfoResponse>;
  rename(params: SpaceRenameRequest): Promise<WeComBaseResponse>;
  dismiss(params: SpaceDismissRequest): Promise<WeComBaseResponse>;
}

export function createSpaceApi(client: ApiClient): SpaceApi {
  return {
    create: (params) => client.post("space_create", params),
    info: (params) => client.post("new_space_info", params),
    rename: (params) => client.post("space_rename", params),
    dismiss: (params) => client.post("space_dismiss", params),
  };
}
