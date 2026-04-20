import type { ApiClient } from "../../../api/client";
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

export function createPermissionApi(client: ApiClient): PermissionApi {
  return {
    spaceAclAdd: (params) => client.post("space_acl_add", params),
    spaceAclDel: (params) => client.post("space_acl_del", params),
    spaceSetting: (params) => client.post("space_setting", params),
    spaceShare: (params) => client.post("space_share", params),
    fileAclAdd: (params) => client.post("file_acl_add", params),
    fileAclDel: (params) => client.post("file_acl_del", params),
    filePermission: (params) => client.post("get_file_permission", params),
    fileSetting: (params) => client.post("file_setting", params),
    fileShare: (params) => client.post("file_share", params),
  };
}
