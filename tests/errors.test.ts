import { describe, test, expect } from "bun:test";
import { WeComApiError, formatMcpError } from "../src/errors";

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

describe("formatMcpError", () => {
  test("formats uncatalogued WeComApiError for MCP response", () => {
    const err = new WeComApiError(999999, "some error");
    const result = formatMcpError(err);
    expect(result).toEqual({
      isError: true,
      content: [
        {
          type: "text",
          text: "WeCom API error 999999: some error",
        },
      ],
    });
  });

  test("formats generic Error for MCP response", () => {
    const err = new Error("network failure");
    const result = formatMcpError(err);
    expect(result).toEqual({
      isError: true,
      content: [
        {
          type: "text",
          text: "network failure",
        },
      ],
    });
  });
});
