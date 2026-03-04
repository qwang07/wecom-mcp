import { describe, test, expect } from "bun:test";
import { createApiClient } from "../../src/api/client";
import { WeComApiError } from "../../src/errors";
import type { TokenManager } from "../../src/auth/token-manager";

function createMockTokenManager(token = "test_token"): TokenManager & { invalidateCalled: boolean } {
  return {
    invalidateCalled: false,
    async getToken() {
      return token;
    },
    invalidate() {
      this.invalidateCalled = true;
    },
  };
}

function createMockFetch(responses: Array<Record<string, unknown>>) {
  let callIndex = 0;
  const calls: Array<{ url: string; body: unknown }> = [];

  const fetchFn = async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(init?.body as string) });
    return {
      ok: true,
      json: async () => responses[callIndex++],
    } as Response;
  };

  return { fetchFn, calls };
}

describe("createApiClient", () => {
  test("post sends correct request to WeCom API", async () => {
    const tm = createMockTokenManager("my_token");
    const { fetchFn, calls } = createMockFetch([
      { errcode: 0, errmsg: "ok", spaceid: "sp1" },
    ]);

    const client = createApiClient(tm, fetchFn);
    const result = await client.post<{ spaceid: string }>("space_create", {
      userid: "user1",
      space_name: "test",
    });

    expect(result.spaceid).toBe("sp1");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      "https://qyapi.weixin.qq.com/cgi-bin/wedrive/space_create?access_token=my_token"
    );
    expect(calls[0].body).toEqual({ userid: "user1", space_name: "test" });
  });

  test("post throws WeComApiError on non-zero errcode", async () => {
    const tm = createMockTokenManager();
    const { fetchFn } = createMockFetch([
      { errcode: 60011, errmsg: "no permission" },
    ]);

    const client = createApiClient(tm, fetchFn);
    try {
      await client.post("space_create", {});
      expect(true).toBe(false); // should not reach
    } catch (err) {
      expect(err).toBeInstanceOf(WeComApiError);
      expect((err as WeComApiError).errcode).toBe(60011);
    }
  });

  test("post retries once on token expiry error", async () => {
    let tokenValue = "expired_token";
    const tm: TokenManager & { invalidateCalled: boolean } = {
      invalidateCalled: false,
      async getToken() {
        return tokenValue;
      },
      invalidate() {
        this.invalidateCalled = true;
        tokenValue = "fresh_token";
      },
    };

    const { fetchFn, calls } = createMockFetch([
      { errcode: 42001, errmsg: "access_token expired" },
      { errcode: 0, errmsg: "ok", data: "success" },
    ]);

    const client = createApiClient(tm, fetchFn);
    const result = await client.post<{ data: string }>("file_list", { spaceid: "s1" });

    expect(result.data).toBe("success");
    expect(calls).toHaveLength(2);
    expect(tm.invalidateCalled).toBe(true);
    expect(calls[1].url).toContain("access_token=fresh_token");
  });

  test("post does not retry on non-token errors", async () => {
    const tm = createMockTokenManager();
    const { fetchFn, calls } = createMockFetch([
      { errcode: 60011, errmsg: "no permission" },
    ]);

    const client = createApiClient(tm, fetchFn);
    await expect(client.post("space_create", {})).rejects.toThrow("no permission");
    expect(calls).toHaveLength(1);
  });
});
