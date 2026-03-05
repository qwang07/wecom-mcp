import type { WeComConfig } from "../config";
import { WeComApiError } from "../errors";

const TOKEN_URL = "https://qyapi.weixin.qq.com/cgi-bin/gettoken";
const SAFETY_MARGIN_MS = 300_000; // 5 minutes before expiry

export type FetchFn = (url: string) => Promise<Response>;

export interface TokenManager {
  getToken(): Promise<string>;
  invalidate(): void;
}

export function createTokenManager(
  config: WeComConfig,
  fetchFn: FetchFn = globalThis.fetch
): TokenManager {
  let cachedToken: string | null = null;
  let expiresAt = 0;
  let pendingRefresh: Promise<string> | null = null;

  async function refresh(): Promise<string> {
    const url = `${TOKEN_URL}?corpid=${encodeURIComponent(config.corpId)}&corpsecret=${encodeURIComponent(config.corpSecret)}`;
    const resp = await fetchFn(url);
    const data = await resp.json();

    if (data.errcode !== 0) {
      throw new WeComApiError(data.errcode, data.errmsg);
    }

    const token: string = data.access_token;
    cachedToken = token;
    expiresAt = Date.now() + data.expires_in * 1000 - SAFETY_MARGIN_MS;
    return token;
  }

  return {
    async getToken(): Promise<string> {
      if (cachedToken && Date.now() < expiresAt) {
        return cachedToken;
      }

      if (!pendingRefresh) {
        pendingRefresh = refresh().finally(() => {
          pendingRefresh = null;
        });
      }

      return pendingRefresh;
    },

    invalidate(): void {
      cachedToken = null;
      expiresAt = 0;
      pendingRefresh = null;
    },
  };
}
