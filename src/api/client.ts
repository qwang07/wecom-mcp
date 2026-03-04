import type { TokenManager } from "../auth/token-manager";
import { WeComApiError } from "../errors";
import type { WeComBaseResponse } from "./types";

const BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin/wedrive";

export type HttpFetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface ApiClient {
  post<T>(endpoint: string, body: Record<string, unknown>): Promise<T>;
}

export function createApiClient(
  tokenManager: TokenManager,
  fetchFn: HttpFetchFn = globalThis.fetch
): ApiClient {
  async function doPost<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
    const token = await tokenManager.getToken();
    const url = `${BASE_URL}/${endpoint}?access_token=${token}`;

    const resp = await fetchFn(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    } as RequestInit);

    const data = (await resp.json()) as WeComBaseResponse & T;

    if (data.errcode !== 0) {
      throw new WeComApiError(data.errcode, data.errmsg);
    }

    return data as T;
  }

  return {
    async post<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
      try {
        return await doPost<T>(endpoint, body);
      } catch (err) {
        if (err instanceof WeComApiError && err.isTokenExpired) {
          tokenManager.invalidate();
          return doPost<T>(endpoint, body);
        }
        throw err;
      }
    },
  };
}
