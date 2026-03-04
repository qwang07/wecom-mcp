import { describe, test, expect } from "bun:test";
import { createTokenManager } from "../../src/auth/token-manager";

function createMockFetch(responses: Array<{ access_token: string; expires_in: number }>) {
  let callIndex = 0;
  const calls: Array<{ url: string }> = [];

  const fetchFn = async (url: string) => {
    calls.push({ url });
    const resp = responses[callIndex++];
    return {
      ok: true,
      json: async () => ({
        errcode: 0,
        errmsg: "ok",
        ...resp,
      }),
    } as Response;
  };

  return { fetchFn, calls };
}

describe("createTokenManager", () => {
  const config = { corpId: "corp1", corpSecret: "secret1" };

  test("getToken fetches and returns access token", async () => {
    const { fetchFn, calls } = createMockFetch([
      { access_token: "token_abc", expires_in: 7200 },
    ]);

    const tm = createTokenManager(config, fetchFn);
    const token = await tm.getToken();

    expect(token).toBe("token_abc");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain("corpid=corp1");
    expect(calls[0].url).toContain("corpsecret=secret1");
  });

  test("getToken caches token on subsequent calls", async () => {
    const { fetchFn, calls } = createMockFetch([
      { access_token: "token_cached", expires_in: 7200 },
    ]);

    const tm = createTokenManager(config, fetchFn);
    const t1 = await tm.getToken();
    const t2 = await tm.getToken();

    expect(t1).toBe("token_cached");
    expect(t2).toBe("token_cached");
    expect(calls).toHaveLength(1);
  });

  test("getToken refreshes when token is expired", async () => {
    const { fetchFn, calls } = createMockFetch([
      { access_token: "old_token", expires_in: 0 }, // expires immediately
      { access_token: "new_token", expires_in: 7200 },
    ]);

    const tm = createTokenManager(config, fetchFn);
    const t1 = await tm.getToken();
    expect(t1).toBe("old_token");

    // Wait a tick so the 0s expiry takes effect
    await new Promise((r) => setTimeout(r, 10));
    const t2 = await tm.getToken();
    expect(t2).toBe("new_token");
    expect(calls).toHaveLength(2);
  });

  test("concurrent getToken calls share the same fetch promise", async () => {
    let resolvePromise: (v: Response) => void;
    const calls: number[] = [];

    const fetchFn = (_url: string) => {
      calls.push(1);
      return new Promise<Response>((resolve) => {
        resolvePromise = resolve;
      });
    };

    const tm = createTokenManager(config, fetchFn);

    // Start two concurrent requests
    const p1 = tm.getToken();
    const p2 = tm.getToken();

    // Resolve the single fetch
    resolvePromise!({
      ok: true,
      json: async () => ({
        errcode: 0,
        errmsg: "ok",
        access_token: "shared_token",
        expires_in: 7200,
      }),
    } as Response);

    const [t1, t2] = await Promise.all([p1, p2]);
    expect(t1).toBe("shared_token");
    expect(t2).toBe("shared_token");
    expect(calls).toHaveLength(1); // Only one fetch call
  });

  test("invalidate forces next getToken to refresh", async () => {
    const { fetchFn, calls } = createMockFetch([
      { access_token: "first", expires_in: 7200 },
      { access_token: "second", expires_in: 7200 },
    ]);

    const tm = createTokenManager(config, fetchFn);
    const t1 = await tm.getToken();
    expect(t1).toBe("first");

    tm.invalidate();
    const t2 = await tm.getToken();
    expect(t2).toBe("second");
    expect(calls).toHaveLength(2);
  });

  test("getToken throws on API error", async () => {
    const fetchFn = async () =>
      ({
        ok: true,
        json: async () => ({
          errcode: 40013,
          errmsg: "invalid corpid",
        }),
      }) as Response;

    const tm = createTokenManager(config, fetchFn);
    await expect(tm.getToken()).rejects.toThrow("invalid corpid");
  });
});
