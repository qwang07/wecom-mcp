import type { TokenManager } from "../auth/token-manager";
import { WeComApiError } from "../errors";
import { buildQueryString, type QueryParams } from "../util/http";
import type { WeComBaseResponse } from "./types";

export const CONTACT_BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin";
export const APPROVAL_BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin/oa";
export const DRIVE_BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin/wedrive";
export const DOC_BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin/wedoc";

export type HttpFetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface ApiClientOptions {
  baseUrl: string;
}

export interface ApiClient {
  post<T>(endpoint: string, body: unknown): Promise<T>;
  get<T>(endpoint: string, params?: QueryParams): Promise<T>;
}

function appendQuery(params: QueryParams | undefined): string {
  if (!params) return "";
  const qs = buildQueryString(params);
  return qs ? `&${qs}` : "";
}

export function createApiClient(
  tokenManager: TokenManager,
  options: ApiClientOptions,
  fetchFn: HttpFetchFn = globalThis.fetch
): ApiClient {
  const { baseUrl } = options;

  async function request<T>(
    method: "GET" | "POST",
    endpoint: string,
    body: unknown,
    params?: QueryParams
  ): Promise<T> {
    const token = await tokenManager.getToken();
    const url = `${baseUrl}/${endpoint}?access_token=${token}${appendQuery(params)}`;

    const init: RequestInit = {
      method,
      headers: { "Content-Type": "application/json" },
    };
    if (method === "POST") {
      init.body = JSON.stringify(body);
    }

    const resp = await fetchFn(url, init);
    const data = (await resp.json()) as WeComBaseResponse & T;

    if (data.errcode !== 0) {
      throw new WeComApiError(data.errcode, data.errmsg);
    }

    return data as T;
  }

  // One-shot retry: on token-expired, invalidate + retry exactly once. A second
  // 40014/42001 propagates as WeComApiError — we never recurse. See spec §2.5.
  async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (!(err instanceof WeComApiError) || !err.isTokenExpired) throw err;
      tokenManager.invalidate();
      return fn();
    }
  }

  return {
    async post<T>(endpoint: string, body: unknown): Promise<T> {
      return withRetry(() => request<T>("POST", endpoint, body));
    },
    async get<T>(endpoint: string, params?: QueryParams): Promise<T> {
      return withRetry(() => request<T>("GET", endpoint, undefined, params));
    },
  };
}
