import type { ApiClient } from "../../../api/client";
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

export function createFileApi(client: ApiClient): FileApi {
  return {
    list: (params) => client.post("file_list", params),
    info: (params) => client.post("file_info", params),
    download: (params) => client.post("file_download", params),
    create: (params) => client.post("file_create", params),
    rename: (params) => client.post("file_rename", params),
    move: (params) => client.post("file_move", params),
    delete: (params) => client.post("file_delete", params),
    upload: (params) => client.post("file_upload", params),
    uploadInit: (params) => client.post("file_upload_init", params),
    uploadPart: (params) => client.post("file_upload_part", params),
  };
}
