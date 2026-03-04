import type { ApiClient } from "./client";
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
    create: (params) => client.post("space_create", params as unknown as Record<string, unknown>),
    info: (params) => client.post("space_info", params as unknown as Record<string, unknown>),
    rename: (params) => client.post("space_rename", params as unknown as Record<string, unknown>),
    dismiss: (params) => client.post("space_dismiss", params as unknown as Record<string, unknown>),
  };
}
