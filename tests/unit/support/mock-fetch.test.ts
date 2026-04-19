import { describe, expect, test } from "bun:test";
import {
  createApiClient,
  DRIVE_BASE_URL,
} from "../../../src/api/client";
import type { TokenManager } from "../../../src/auth/token-manager";
import {
  mockByUrl,
  mockError,
  mockSequence,
  mockSingle,
} from "./mock-fetch";

function tm(token = "tok"): TokenManager {
  return {
    async getToken() {
      return token;
    },
    invalidate() {},
  };
}

describe("mockSingle", () => {
  test("returns the canned response for every call", async () => {
    const client = createApiClient(
      tm(),
      { baseUrl: DRIVE_BASE_URL },
      mockSingle({ errcode: 0, errmsg: "ok", n: 1 }),
    );
    const r = await client.post<{ n: number }>("x", {});
    expect(r.n).toBe(1);
  });
});

describe("mockByUrl", () => {
  test("dispatches by substring; falls back when unmatched", async () => {
    const fetchFn = mockByUrl({
      "/foo": { errcode: 0, errmsg: "ok", tag: "foo" },
      "/bar": { errcode: 0, errmsg: "ok", tag: "bar" },
    });
    const client = createApiClient(tm(), { baseUrl: "http://x" }, fetchFn);
    const a = await client.post<{ tag: string }>("foo", {});
    const b = await client.post<{ tag: string }>("bar", {});
    expect(a.tag).toBe("foo");
    expect(b.tag).toBe("bar");
  });

  test("uses fallback for unmatched URL", async () => {
    const fetchFn = mockByUrl({}, { errcode: 99, errmsg: "fallback" });
    const client = createApiClient(tm(), { baseUrl: "http://x" }, fetchFn);
    await expect(client.post("anything", {})).rejects.toThrow(/fallback/);
  });
});

describe("mockSequence", () => {
  test("returns sequenced responses and tracks calls", async () => {
    const { fetchFn, calls } = mockSequence([
      { errcode: 42001, errmsg: "token expired" },
      { errcode: 0, errmsg: "ok", n: 2 },
    ]);
    const client = createApiClient(tm(), { baseUrl: "http://x" }, fetchFn);
    const r = await client.post<{ n: number }>("foo", {});
    expect(r.n).toBe(2);
    expect(calls.length).toBe(2);
  });

  test("reuses last entry after sequence exhausted", async () => {
    const { fetchFn, calls } = mockSequence([{ errcode: 0, errmsg: "ok" }]);
    const client = createApiClient(tm(), { baseUrl: "http://x" }, fetchFn);
    await client.post("a", {});
    await client.post("b", {});
    expect(calls.length).toBe(2);
  });
});

describe("mockError", () => {
  test("produces a WeCom-style error response", async () => {
    const client = createApiClient(
      tm(),
      { baseUrl: "http://x" },
      mockError(301055, "no permission"),
    );
    await expect(client.post("foo", {})).rejects.toThrow(/no permission/);
  });
});
