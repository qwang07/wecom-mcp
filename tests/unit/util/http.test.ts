import { describe, expect, test } from "bun:test";
import { buildQueryString } from "../../../src/util/http";

describe("buildQueryString", () => {
  test("spec example: skips null, encodes Chinese", () => {
    const qs = buildQueryString({ id: 1, name: "张三", skip: null });
    expect(qs).toBe("id=1&name=%E5%BC%A0%E4%B8%89");
  });

  test("empty object returns empty string", () => {
    expect(buildQueryString({})).toBe("");
  });

  test("all skipped values returns empty string", () => {
    expect(buildQueryString({ a: null, b: undefined })).toBe("");
  });

  test("no leading & or ?", () => {
    const qs = buildQueryString({ a: 1 });
    expect(qs.startsWith("&")).toBe(false);
    expect(qs.startsWith("?")).toBe(false);
    expect(qs).toBe("a=1");
  });

  test("encodes special characters in keys and values", () => {
    const qs = buildQueryString({ "q&p": "a=b&c" });
    expect(qs).toBe("q%26p=a%3Db%26c");
  });

  test("stringifies numbers", () => {
    expect(buildQueryString({ n: 42 })).toBe("n=42");
  });
});
