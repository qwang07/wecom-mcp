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
  /**
   * Like `post`, but DOES NOT throw on `errcode !== 0`. Returns the full
   * response body (including `errcode`, `errmsg`, and any partial-success
   * payload). Used by endpoints with non-atomic batch semantics where the
   * response body on error still carries actionable state (e.g.
   * spreadsheet/batch_update returns data.responses for succeeded ops).
   * Token-expired retry (40014/42001) still applies.
   */
  postRaw<T extends WeComBaseResponse>(endpoint: string, body: unknown): Promise<T>;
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
    const data = await requestRaw<WeComBaseResponse & T>(method, endpoint, body, params);
    if (data.errcode !== 0) {
      throw new WeComApiError(data.errcode, data.errmsg);
    }
    return data as T;
  }

  async function requestRaw<T extends WeComBaseResponse>(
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
    const data = (await resp.json()) as T;
    // Token-expired retry is handled by withRawRetry below; all other
    // non-zero errcodes flow back to caller unchanged.
    return data;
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

  // Raw-variant retry: token-expired check on the response body (no throw
  // for errcode semantics the caller cares about). Mirrors withRetry's
  // one-shot recovery (spec §2.5): on first 40014/42001 invalidate + retry
  // exactly once. A SECOND token-expired errcode is NOT returned as a
  // partial_success envelope — it's a genuine auth failure, throw
  // WeComApiError so it flows through formatMcpError's catalog like any
  // other exhausted-retry error.
  const TOKEN_EXPIRED = new Set([40014, 42001]);
  async function withRawRetry<T extends WeComBaseResponse>(
    fn: () => Promise<T>,
  ): Promise<T> {
    const first = await fn();
    if (!TOKEN_EXPIRED.has(first.errcode)) return first;
    tokenManager.invalidate();
    const second = await fn();
    if (TOKEN_EXPIRED.has(second.errcode)) {
      throw new WeComApiError(second.errcode, second.errmsg);
    }
    return second;
  }

  return {
    async post<T>(endpoint: string, body: unknown): Promise<T> {
      return withRetry(() => request<T>("POST", endpoint, body));
    },
    async get<T>(endpoint: string, params?: QueryParams): Promise<T> {
      return withRetry(() => request<T>("GET", endpoint, undefined, params));
    },
    async postRaw<T extends WeComBaseResponse>(
      endpoint: string,
      body: unknown,
    ): Promise<T> {
      return withRawRetry(() => requestRaw<T>("POST", endpoint, body));
    },
  };
}
