import { describe, expect, test } from "bun:test";
import type { McpToolResult } from "../../../src/errors";
import {
  assertMcpError,
  assertMcpSuccess,
  assertNoPrivacyFields,
  assertZodRejection,
} from "./assertions";

function success(text: string): McpToolResult {
  return { content: [{ type: "text", text }] };
}

function errorResult(text: string): McpToolResult {
  return { isError: true, content: [{ type: "text", text }] };
}

describe("assertMcpSuccess", () => {
  test("passes for plain success", () => {
    assertMcpSuccess(success(JSON.stringify({ ok: true })));
  });

  test("invokes predicate on parsed JSON", () => {
    let seen: unknown;
    assertMcpSuccess<{ n: number }>(success('{"n":42}'), (data) => {
      seen = data.n;
    });
    expect(seen).toBe(42);
  });

  test("fails when isError is set", () => {
    expect(() => assertMcpSuccess(errorResult("bad"))).toThrow();
  });
});

describe("assertMcpError", () => {
  test("passes when isError is set", () => {
    assertMcpError(errorResult("some error"));
  });

  test("passes when expected errcode appears in text", () => {
    assertMcpError(errorResult("errcode=60011 blah"), 60011);
  });

  test("fails when errcode does not appear", () => {
    expect(() => assertMcpError(errorResult("mismatch"), 12345)).toThrow();
  });

  test("fails when success is passed", () => {
    expect(() => assertMcpError(success("ok"))).toThrow();
  });
});

describe("assertNoPrivacyFields", () => {
  test("passes for object without any privacy keys", () => {
    assertNoPrivacyFields({ userid: "u", name: "Alice" });
  });

  test("fails when privacy key present", () => {
    expect(() => assertNoPrivacyFields({ mobile: "13800" })).toThrow();
  });
});

describe("assertZodRejection", () => {
  test("passes for a handler that returns an error result", async () => {
    const handler = async () => errorResult("Required");
    await assertZodRejection(handler, {}, "Required");
  });

  test("fails when handler returns success", async () => {
    const handler = async () => success("ok");
    await expect(assertZodRejection(handler, {})).rejects.toThrow();
  });
});
