// WeCom Drive API request/response type definitions
import type { WeComBaseResponse } from "../../../api/types";
import type {
  FileAuthScope,
  FileCreateType,
  FileSortType,
  FileStatus,
  FileType,
  SpaceSecureSetting,
} from "../../../schemas/drive";
export type { WeComBaseResponse };

// --- Space ---

export interface SpaceCreateRequest {
  space_name: string;
  auth_info?: AuthInfo[];
  space_sub_type?: number;
}

export interface SpaceCreateResponse extends WeComBaseResponse {
  spaceid: string;
}

export interface SpaceRenameRequest {
  spaceid: string;
  space_name: string;
}

export interface SpaceDismissRequest {
  spaceid: string;
}

export interface SpaceInfoRequest {
  spaceid: string;
}

export interface SpaceInfoResponse extends WeComBaseResponse {
  space_info: {
    spaceid: string;
    space_name: string;
    auth_list: {
      auth_info: AuthInfo[];
      quit_userid: string[];
    };
    space_sub_type: 0;
    secure_setting: SpaceSecureSetting;
  };
}

export interface SpaceAclAddRequest {
  spaceid: string;
  auth_info: AuthInfo[];
}

export interface SpaceAclDelEntry {
  type: 1 | 2;
  userid?: string;
  departmentid?: number;
}

export interface SpaceAclDelRequest {
  spaceid: string;
  auth_info: SpaceAclDelEntry[];
}

export interface SpaceSettingRequest {
  spaceid: string;
  enable_watermark?: boolean;
  enable_confidential_mode?: boolean;
  share_url_no_approve?: boolean;
  share_url_no_approve_default_auth?: 1 | 2 | 4 | 5 | 200;
  default_file_scope?: 1 | 2;
  ban_share_external?: boolean;
}

export interface SpaceShareRequest {
  spaceid: string;
}

export interface SpaceShareResponse extends WeComBaseResponse {
  space_share_url: string;
}

// --- Auth Info ---

export interface AuthInfo {
  type: 1 | 2; // 1=member, 2=department
  userid?: string;
  departmentid?: number;
  auth: number; // permission level
}

// --- File ---

export interface FileListRequest {
  spaceid: string;
  fatherid: string;
  sort_type: FileSortType;
  start: number;
  limit: number;
}

export interface FileItem {
  fileid: string;
  file_name: string;
  spaceid: string;
  fatherid: string;
  file_size: number;
  ctime: number;
  mtime: number;
  file_type: FileType;
  file_status: FileStatus;
  sha: string;
  md5: string;
  url?: string;
}

export interface FileListResponse extends WeComBaseResponse {
  has_more: boolean;
  next_start: number;
  file_list: {
    item: FileItem[];
  };
}

export interface FileInfoRequest {
  fileid: string;
}

export interface FileInfoResponse extends WeComBaseResponse {
  file_info: FileItem;
}

export interface FileCreateRequest {
  spaceid: string;
  fatherid: string;
  file_type: FileCreateType; // 1=folder, 3=doc, 4=sheet (file_upload for type=2)
  file_name: string;
}

export interface FileCreateResponse extends WeComBaseResponse {
  fileid: string;
  url?: string;
}

export interface FileRenameRequest {
  fileid: string;
  new_name: string;
}

export interface FileRenameResponse extends WeComBaseResponse {
  file: Omit<FileItem, "url">;
}

export interface FileMoveRequest {
  fatherid: string; // destination folder
  replace?: boolean;
  fileid: string[];
}

export interface FileMoveResponse extends WeComBaseResponse {
  file_list: {
    item: Array<Omit<FileItem, "url">>; // move response omits url even for WeDoc types
  };
}

export interface FileDeleteRequest {
  fileid: string[];
}

export interface FileDownloadRequest {
  fileid: string;
}

export interface FileDownloadResponse extends WeComBaseResponse {
  download_url: string;
  cookie_name: string;
  cookie_value: string;
}

export interface FileUploadRequest {
  spaceid: string;
  fatherid: string;
  file_name: string;
  file_base64_content: string;
}

export interface FileUploadResponse extends WeComBaseResponse {
  fileid: string;
}

// --- Chunked Upload ---

export interface FileUploadInitRequest {
  spaceid: string;
  fatherid: string;
  file_name: string;
  size: number;
  block_sha: string[];
}

export interface FileUploadInitResponse extends WeComBaseResponse {
  upload_key: string;
}

export interface FileUploadPartRequest {
  upload_key: string;
  index: number;
  file_base64_content: string;
}

// --- File Permissions ---

export interface FileAclAddRequest {
  fileid: string;
  auth_info: AuthInfo[];
}

export interface FileAclDelEntry {
  type: 1 | 2;
  userid: string;
  departmentid?: number;
}

export interface FileAclDelRequest {
  fileid: string;
  auth_info: FileAclDelEntry[];
}

export interface FileSettingRequest {
  fileid: string;
  auth_scope: FileAuthScope;
  auth?: 1 | 4;
}

export interface FileShareRequest {
  fileid: string;
}

export interface FileShareResponse extends WeComBaseResponse {
  share_url: string;
}

export interface FilePermissionRequest {
  fileid: string;
}

export interface FilePermissionAclEntry {
  type: 1 | 2;
  userid: string;
  departmentid?: number;
  auth: 1;
}

export interface FileShareRange {
  enable_corp_internal: boolean;
  corp_internal_auth: number;
  enable_corp_external: boolean;
  corp_external_auth: number;
  corp_internal_approve_only_by_admin?: boolean;
  corp_external_approve_only_by_admin?: boolean;
}

export interface FileSecureSetting {
  enable_readonly_copy: boolean;
  modify_only_by_admin: boolean;
  enable_readonly_comment: boolean;
  ban_share_external: boolean;
}

export interface FileWatermark {
  text: string;
  margin_type: 1 | 2;
  show_visitor_name: boolean;
  force_by_admin: boolean;
  show_text: boolean;
  force_by_space_admin: boolean;
}

export interface FilePermissionResponse extends WeComBaseResponse {
  share_range: FileShareRange;
  secure_setting: FileSecureSetting;
  inherit_father_auth: {
    auth_list: FilePermissionAclEntry[];
    inherit: boolean;
  };
  file_member_list?: FilePermissionAclEntry[];
  member_list?: FilePermissionAclEntry[];
  co_auth_list?: FilePermissionAclEntry[];
  watermark: FileWatermark;
}
