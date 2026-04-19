import { describe, expect, test } from "bun:test";
import {
  LangTextSchema,
  PaginationInputSchema,
  UserOrTmpExternalUseridSchema,
  WeComBaseResponseSchema,
  XorDocidFormidSchema,
  type LangText,
} from "../../../src/schemas/common";

describe("WeComBaseResponseSchema", () => {
  test("accepts valid base response", () => {
    expect(WeComBaseResponseSchema.safeParse({ errcode: 0, errmsg: "ok" }).success).toBe(true);
  });

  test("passes through extra fields", () => {
    const result = WeComBaseResponseSchema.safeParse({
      errcode: 0,
      errmsg: "ok",
      extra: 42,
    });
    expect(result.success).toBe(true);
    if (result.success) expect((result.data as { extra?: number }).extra).toBe(42);
  });

  test("rejects missing errcode", () => {
    expect(WeComBaseResponseSchema.safeParse({ errmsg: "ok" }).success).toBe(false);
  });
});

describe("LangTextSchema", () => {
  test("accepts zh_CN and en", () => {
    expect(LangTextSchema.safeParse({ text: "中", lang: "zh_CN" }).success).toBe(true);
    expect(LangTextSchema.safeParse({ text: "en", lang: "en" }).success).toBe(true);
  });

  test("rejects invalid lang", () => {
    expect(LangTextSchema.safeParse({ text: "x", lang: "zh-CN" }).success).toBe(false);
  });

  test("inferred type usable", () => {
    const v: LangText = { text: "a", lang: "en" };
    expect(v.lang).toBe("en");
  });
});

describe("PaginationInputSchema", () => {
  test("accepts empty", () => {
    expect(PaginationInputSchema.safeParse({}).success).toBe(true);
  });

  test("accepts offset + limit", () => {
    expect(PaginationInputSchema.safeParse({ offset: 0, limit: 10 }).success).toBe(true);
  });

  test("rejects negative offset", () => {
    expect(PaginationInputSchema.safeParse({ offset: -1 }).success).toBe(false);
  });

  test("rejects non-positive limit", () => {
    expect(PaginationInputSchema.safeParse({ limit: 0 }).success).toBe(false);
  });
});

describe("XorDocidFormidSchema", () => {
  test("accepts docid only", () => {
    expect(XorDocidFormidSchema.safeParse({ docid: "d" }).success).toBe(true);
  });

  test("accepts formid only", () => {
    expect(XorDocidFormidSchema.safeParse({ formid: "f" }).success).toBe(true);
  });

  test("rejects both", () => {
    expect(XorDocidFormidSchema.safeParse({ docid: "d", formid: "f" }).success).toBe(false);
  });

  test("rejects neither", () => {
    expect(XorDocidFormidSchema.safeParse({}).success).toBe(false);
  });
});

describe("UserOrTmpExternalUseridSchema", () => {
  test("accepts userid only", () => {
    expect(UserOrTmpExternalUseridSchema.safeParse({ userid: "u" }).success).toBe(true);
  });

  test("accepts tmp_external_userid only", () => {
    expect(
      UserOrTmpExternalUseridSchema.safeParse({ tmp_external_userid: "t" }).success
    ).toBe(true);
  });

  test("rejects both", () => {
    expect(
      UserOrTmpExternalUseridSchema.safeParse({ userid: "u", tmp_external_userid: "t" }).success
    ).toBe(false);
  });
});
