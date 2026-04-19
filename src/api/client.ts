import type { TokenManager } from "../auth/token-manager";
import { WeComApiError } from "../errors";
import type { WeComBaseResponse } from "./types";

export const CONTACT_BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin";
export const APPROVAL_BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin/oa";
export const DRIVE_BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin/wedrive";
export const DOC_BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin/wedoc";

export type HttpFetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface ApiClientOptions {
  baseUrl: string;
}

export type QueryParams = Record<string, string | number | boolean | null | undefined>;

export interface ApiClient {
  post<T>(endpoint: string, body: unknown): Promise<T>;
  get<T>(endpoint: string, params?: QueryParams): Promise<T>;
}

function encodeQuery(params: QueryParams | undefined): string {
  if (!params) return "";
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined) continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.length > 0 ? `&${parts.join("&")}` : "";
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
    const url = `${baseUrl}/${endpoint}?access_token=${token}${encodeQuery(params)}`;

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

  async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof WeComApiError && err.isTokenExpired) {
        tokenManager.invalidate();
        return fn();
      }
      throw err;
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
