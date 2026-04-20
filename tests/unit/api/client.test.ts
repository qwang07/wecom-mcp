import { describe, expect, test } from "bun:test";
import {
  APPROVAL_BASE_URL,
  CONTACT_BASE_URL,
  DOC_BASE_URL,
  DRIVE_BASE_URL,
  createApiClient,
} from "../../../src/api/client";
import type { TokenManager } from "../../../src/auth/token-manager";

function fakeTokenManager(token = "tok"): TokenManager {
  return {
    async getToken() {
      return token;
    },
    invalidate() {},
  };
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("createApiClient", () => {
  test("post uses the configured baseUrl", async () => {
    const calls: string[] = [];
    const client = createApiClient(
      fakeTokenManager(),
      { baseUrl: "https://example.com/api" },
      async (url) => {
        calls.push(url);
        return jsonResponse({ errcode: 0, errmsg: "ok" });
      }
    );

    await client.post("foo", {});

    expect(calls[0]).toBe("https://example.com/api/foo?access_token=tok");
  });

  test("DRIVE_BASE_URL matches the WeCom drive endpoint", () => {
    expect(DRIVE_BASE_URL).toBe("https://qyapi.weixin.qq.com/cgi-bin/wedrive");
  });

  test("module base URLs match spec §2.5 exactly", () => {
    expect(CONTACT_BASE_URL).toBe("https://qyapi.weixin.qq.com/cgi-bin");
    expect(APPROVAL_BASE_URL).toBe("https://qyapi.weixin.qq.com/cgi-bin/oa");
    expect(DRIVE_BASE_URL).toBe("https://qyapi.weixin.qq.com/cgi-bin/wedrive");
    expect(DOC_BASE_URL).toBe("https://qyapi.weixin.qq.com/cgi-bin/wedoc");
  });

  test("get() issues GET with access_token and query params", async () => {
    const calls: { url: string; method: string | undefined }[] = [];
    const client = createApiClient(
      fakeTokenManager(),
      { baseUrl: "https://example.com/api" },
      async (url, init) => {
        calls.push({ url, method: init?.method });
        return jsonResponse({ errcode: 0, errmsg: "ok", data: 1 });
      }
    );

    await client.get("things", { id: 1, name: "张三", skip: null });

    expect(calls[0]?.method ?? "GET").toBe("GET");
    expect(calls[0]?.url).toBe(
      "https://example.com/api/things?access_token=tok&id=1&name=%E5%BC%A0%E4%B8%89"
    );
  });

  test("get() without params only appends access_token", async () => {
    const calls: string[] = [];
    const client = createApiClient(
      fakeTokenManager(),
      { baseUrl: "https://example.com/api" },
      async (url) => {
        calls.push(url);
        return jsonResponse({ errcode: 0, errmsg: "ok" });
      }
    );

    await client.get("ping");

    expect(calls[0]).toBe("https://example.com/api/ping?access_token=tok");
  });

  test("post retries once after token-expired error", async () => {
    let count = 0;
    const tm: TokenManager = {
      async getToken() {
        count++;
        return `tok${count}`;
      },
      invalidate() {},
    };
    const urls: string[] = [];
    const client = createApiClient(tm, { baseUrl: "https://x.example/api" }, async (url) => {
      urls.push(url);
      if (urls.length === 1) {
        return jsonResponse({ errcode: 42001, errmsg: "access_token expired" });
      }
      return jsonResponse({ errcode: 0, errmsg: "ok" });
    });

    await client.post("foo", { a: 1 });
    expect(urls).toHaveLength(2);
  });

  test("second 42001 after retry propagates — no further retry", async () => {
    const invalidates: number[] = [];
    const tm: TokenManager = {
      async getToken() {
        return "tok";
      },
      invalidate() {
        invalidates.push(Date.now());
      },
    };
    const urls: string[] = [];
    const client = createApiClient(tm, { baseUrl: "https://x/api" }, async (url) => {
      urls.push(url);
      return jsonResponse({ errcode: 42001, errmsg: "token expired" });
    });

    await expect(client.post("foo", {})).rejects.toThrow(/42001|token expired/);
    expect(urls).toHaveLength(2);
    expect(invalidates).toHaveLength(1);
  });
});
