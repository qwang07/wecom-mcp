import type { ApiClient } from "./client";
import type {
  SpaceAclAddRequest,
  SpaceAclDelRequest,
  SpaceSettingRequest,
  SpaceShareRequest,
  SpaceShareResponse,
  FileAclAddRequest,
  FileAclDelRequest,
  FileSettingRequest,
  FileShareRequest,
  FileShareResponse,
  FilePermissionRequest,
  FilePermissionResponse,
  WeComBaseResponse,
} from "./types";

export interface PermissionApi {
  spaceAclAdd(params: SpaceAclAddRequest): Promise<WeComBaseResponse>;
  spaceAclDel(params: SpaceAclDelRequest): Promise<WeComBaseResponse>;
  spaceSetting(params: SpaceSettingRequest): Promise<WeComBaseResponse>;
  spaceShare(params: SpaceShareRequest): Promise<SpaceShareResponse>;
  fileAclAdd(params: FileAclAddRequest): Promise<WeComBaseResponse>;
  fileAclDel(params: FileAclDelRequest): Promise<WeComBaseResponse>;
  filePermission(params: FilePermissionRequest): Promise<FilePermissionResponse>;
  fileSetting(params: FileSettingRequest): Promise<WeComBaseResponse>;
  fileShare(params: FileShareRequest): Promise<FileShareResponse>;
}

function asBody(params: unknown): Record<string, unknown> {
  return params as Record<string, unknown>;
}

export function createPermissionApi(client: ApiClient): PermissionApi {
  return {
    spaceAclAdd: (params) => client.post("space_acl_add", asBody(params)),
    spaceAclDel: (params) => client.post("space_acl_del", asBody(params)),
    spaceSetting: (params) => client.post("space_setting", asBody(params)),
    spaceShare: (params) => client.post("space_share", asBody(params)),
    fileAclAdd: (params) => client.post("file_acl_add", asBody(params)),
    fileAclDel: (params) => client.post("file_acl_del", asBody(params)),
    filePermission: (params) => client.post("get_file_permission", asBody(params)),
    fileSetting: (params) => client.post("file_setting", asBody(params)),
    fileShare: (params) => client.post("file_share", asBody(params)),
  };
}
