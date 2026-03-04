import type { ApiClient } from "./client";
import type {
  FileListRequest,
  FileListResponse,
  FileInfoRequest,
  FileInfoResponse,
  FileCreateRequest,
  FileCreateResponse,
  FileRenameRequest,
  FileRenameResponse,
  FileMoveRequest,
  FileMoveResponse,
  FileDeleteRequest,
  FileDownloadRequest,
  FileDownloadResponse,
  FileUploadRequest,
  FileUploadResponse,
  FileUploadInitRequest,
  FileUploadInitResponse,
  FileUploadPartRequest,
  WeComBaseResponse,
} from "./types";

export interface FileApi {
  list(params: FileListRequest): Promise<FileListResponse>;
  info(params: FileInfoRequest): Promise<FileInfoResponse>;
  download(params: FileDownloadRequest): Promise<FileDownloadResponse>;
  create(params: FileCreateRequest): Promise<FileCreateResponse>;
  rename(params: FileRenameRequest): Promise<FileRenameResponse>;
  move(params: FileMoveRequest): Promise<FileMoveResponse>;
  delete(params: FileDeleteRequest): Promise<WeComBaseResponse>;
  upload(params: FileUploadRequest): Promise<FileUploadResponse>;
  uploadInit(params: FileUploadInitRequest): Promise<FileUploadInitResponse>;
  uploadPart(params: FileUploadPartRequest): Promise<WeComBaseResponse>;
}

function asBody(params: unknown): Record<string, unknown> {
  return params as Record<string, unknown>;
}

export function createFileApi(client: ApiClient): FileApi {
  return {
    list: (params) => client.post("file_list", asBody(params)),
    info: (params) => client.post("file_info", asBody(params)),
    download: (params) => client.post("file_download", asBody(params)),
    create: (params) => client.post("file_create", asBody(params)),
    rename: (params) => client.post("file_rename", asBody(params)),
    move: (params) => client.post("file_move", asBody(params)),
    delete: (params) => client.post("file_delete", asBody(params)),
    upload: (params) => client.post("file_upload", asBody(params)),
    uploadInit: (params) => client.post("file_upload_init", asBody(params)),
    uploadPart: (params) => client.post("file_upload_part", asBody(params)),
  };
}
