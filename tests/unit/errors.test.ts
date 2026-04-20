import { describe, expect, test } from "bun:test";
import {
  WECOM_ERROR_CATALOG,
  WeComApiError,
  formatMcpError,
  type WeComErrorInfo,
} from "../../src/errors";

describe("WeComApiError", () => {
  test("stores errcode and errmsg", () => {
    const err = new WeComApiError(40014, "invalid access_token");
    expect(err.errcode).toBe(40014);
    expect(err.errmsg).toBe("invalid access_token");
    expect(err.message).toBe("WeCom API error 40014: invalid access_token");
    expect(err).toBeInstanceOf(Error);
  });

  test("isTokenExpired returns true for 40014", () => {
    const err = new WeComApiError(40014, "invalid access_token");
    expect(err.isTokenExpired).toBe(true);
  });

  test("isTokenExpired returns true for 42001", () => {
    const err = new WeComApiError(42001, "access_token expired");
    expect(err.isTokenExpired).toBe(true);
  });

  test("isTokenExpired returns false for other codes", () => {
    const err = new WeComApiError(60011, "no permission");
    expect(err.isTokenExpired).toBe(false);
  });
});

describe("WECOM_ERROR_CATALOG", () => {
  test("contains required well-known codes", () => {
    const required = [
      -1, 40014, 42001, 40203, 60011, 60111,
      301025, 301026, 301055, 301056, 301057,
      301079, 301086, 301087, 301088, 301112, 301115,
      640016, 620004,
    ];
    for (const code of required) {
      expect(WECOM_ERROR_CATALOG[code]).toBeDefined();
      const entry = WECOM_ERROR_CATALOG[code] as WeComErrorInfo;
      expect(entry.message.length).toBeGreaterThan(0);
    }
  });
});

describe("formatMcpError (enhanced)", () => {
  test("enhances catalogued WeComApiError with message + suggestion", () => {
    const err = new WeComApiError(60011, "no privilege");
    const result = formatMcpError(err);
    expect(result.isError).toBe(true);
    const text = result.content[0]!.text;
    expect(text).toContain("no privilege");
    expect(text).toContain("(errcode=60011)");
    expect(text).toContain(WECOM_ERROR_CATALOG[60011]!.message);
    expect(text).toContain("Suggestion:");
    expect(text).toContain(WECOM_ERROR_CATALOG[60011]!.suggestion!);
  });

  test("falls back to raw message for unknown errcode", () => {
    const err = new WeComApiError(999999, "mystery");
    const result = formatMcpError(err);
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toBe("WeCom API error 999999: mystery");
  });

  test("enhances -1 (generic unknown) with catalog message", () => {
    const err = new WeComApiError(-1, "boom");
    const text = formatMcpError(err).content[0]!.text;
    expect(text).toContain("(errcode=-1)");
    expect(text).toContain("Unknown WeCom internal error");
    expect(text).toContain("Suggestion:");
  });

  test("formats generic Error unchanged", () => {
    const err = new Error("network failure");
    const result = formatMcpError(err);
    expect(result).toEqual({
      isError: true,
      content: [{ type: "text", text: "network failure" }],
    });
  });

  test("catalog entry without suggestion omits Suggestion clause", () => {
    // synthesize an errcode whose catalog entry has no suggestion
    const code = -424242;
    const prev = WECOM_ERROR_CATALOG[code];
    (WECOM_ERROR_CATALOG as Record<number, WeComErrorInfo>)[code] = {
      message: "test-only entry",
    };
    try {
      const err = new WeComApiError(code, "raw");
      const text = formatMcpError(err).content[0]!.text;
      expect(text).toBe(`raw (errcode=${code}): test-only entry`);
    } finally {
      if (prev) {
        (WECOM_ERROR_CATALOG as Record<number, WeComErrorInfo>)[code] = prev;
      } else {
        delete (WECOM_ERROR_CATALOG as Record<number, WeComErrorInfo>)[code];
      }
    }
  });
});
