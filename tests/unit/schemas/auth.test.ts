import { describe, expect, test } from "bun:test";
import {
  AuthInfoSchema,
  DocAuthSchema,
  DocCorpAuthSchema,
  DocDeptAuthEntrySchema,
  DocMemberEntrySchema,
  FileAclDelEntrySchema,
  FileAclEntrySchema,
  SpaceAclDelEntrySchema,
} from "../../../src/schemas/auth";

describe("AuthInfoSchema", () => {
  test("accepts member entry", () => {
    expect(
      AuthInfoSchema.safeParse({ type: 1, userid: "u1", auth: 7 }).success
    ).toBe(true);
  });

  test("accepts department entry", () => {
    expect(
      AuthInfoSchema.safeParse({ type: 2, departmentid: 3, auth: 1 }).success
    ).toBe(true);
  });

  test("rejects entry with both userid and departmentid", () => {
    expect(
      AuthInfoSchema.safeParse({ type: 1, userid: "u", departmentid: 3, auth: 1 }).success
    ).toBe(false);
  });

  test("rejects entry with neither userid nor departmentid", () => {
    expect(AuthInfoSchema.safeParse({ type: 1, auth: 1 }).success).toBe(false);
  });
});

describe("SpaceAclDelEntrySchema", () => {
  test("accepts entry without auth field", () => {
    expect(SpaceAclDelEntrySchema.safeParse({ type: 1, userid: "u" }).success).toBe(true);
  });

  test("xor enforced", () => {
    expect(
      SpaceAclDelEntrySchema.safeParse({ type: 2, userid: "u", departmentid: 1 }).success
    ).toBe(false);
  });
});

describe("FileAclEntrySchema", () => {
  test("accepts entry with userid, type, auth=1", () => {
    expect(
      FileAclEntrySchema.safeParse({ type: 1, userid: "u", auth: 1 }).success
    ).toBe(true);
  });

  test("rejects auth != 1", () => {
    expect(
      FileAclEntrySchema.safeParse({ type: 1, userid: "u", auth: 7 }).success
    ).toBe(false);
  });

  test("requires userid", () => {
    expect(FileAclEntrySchema.safeParse({ type: 1, auth: 1 }).success).toBe(false);
  });
});

describe("FileAclDelEntrySchema", () => {
  test("accepts entry without auth", () => {
    expect(
      FileAclDelEntrySchema.safeParse({ type: 1, userid: "u" }).success
    ).toBe(true);
  });
});

describe("DocAuthSchema", () => {
  test("accepts 1, 2, 7", () => {
    for (const v of [1, 2, 7]) expect(DocAuthSchema.safeParse(v).success).toBe(true);
  });

  test("rejects other values", () => {
    for (const v of [0, 3, 4, 8]) expect(DocAuthSchema.safeParse(v).success).toBe(false);
  });
});

describe("DocCorpAuthSchema", () => {
  test("accepts 1, 2 only", () => {
    expect(DocCorpAuthSchema.safeParse(1).success).toBe(true);
    expect(DocCorpAuthSchema.safeParse(2).success).toBe(true);
    expect(DocCorpAuthSchema.safeParse(7).success).toBe(false);
  });
});

describe("DocMemberEntrySchema", () => {
  test("accepts userid form", () => {
    expect(
      DocMemberEntrySchema.safeParse({ type: 1, userid: "u", auth: 2 }).success
    ).toBe(true);
  });

  test("accepts tmp_external_userid form", () => {
    expect(
      DocMemberEntrySchema.safeParse({
        type: 1,
        tmp_external_userid: "t",
        auth: 1,
      }).success
    ).toBe(true);
  });

  test("rejects when both identifiers present", () => {
    expect(
      DocMemberEntrySchema.safeParse({
        type: 1,
        userid: "u",
        tmp_external_userid: "t",
        auth: 1,
      }).success
    ).toBe(false);
  });

  test("rejects type != 1", () => {
    expect(
      DocMemberEntrySchema.safeParse({ type: 2, userid: "u", auth: 1 }).success
    ).toBe(false);
  });
});

describe("DocDeptAuthEntrySchema", () => {
  test("accepts department entry with DocCorpAuth", () => {
    expect(
      DocDeptAuthEntrySchema.safeParse({ type: 2, departmentid: 3, auth: 2 }).success
    ).toBe(true);
  });

  test("rejects auth=7 (admin not allowed at dept level)", () => {
    expect(
      DocDeptAuthEntrySchema.safeParse({ type: 2, departmentid: 3, auth: 7 }).success
    ).toBe(false);
  });
});
