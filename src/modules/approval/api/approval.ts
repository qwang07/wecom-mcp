import type { ApiClient } from "../../../api/client";
import type {
  ApplyEventRequest,
  ApplyEventResponse,
  GetApprovalDetailRequest,
  GetApprovalDetailResponse,
  GetApprovalInfoRequest,
  GetApprovalInfoResponse,
} from "./types";

export interface ApprovalApi {
  applyEvent(params: ApplyEventRequest): Promise<ApplyEventResponse>;
  getApprovalDetail(
    params: GetApprovalDetailRequest,
  ): Promise<GetApprovalDetailResponse>;
  getApprovalInfo(
    params: GetApprovalInfoRequest,
  ): Promise<GetApprovalInfoResponse>;
}

export function createApprovalApi(client: ApiClient): ApprovalApi {
  return {
    applyEvent: (params) => client.post<ApplyEventResponse>("applyevent", params),
    getApprovalDetail: (params) =>
      client.post<GetApprovalDetailResponse>("getapprovaldetail", params),
    getApprovalInfo: (params) =>
      client.post<GetApprovalInfoResponse>("getapprovalinfo", params),
  };
}
