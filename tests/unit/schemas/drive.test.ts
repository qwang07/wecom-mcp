import { describe, expect, test } from "bun:test";
import {
  FileAuthScopeSchema,
  FileCreateTypeSchema,
  FileSortTypeSchema,
  FileStatusSchema,
  FileTypeSchema,
  ShareUrlAuthSchema,
  SpaceSecureSettingSchema,
  type FileAuthScope,
  type FileCreateType,
  type FileSortType,
  type FileStatus,
  type FileType,
  type ShareUrlAuth,
  type SpaceSecureSetting,
} from "../../../src/schemas/drive";

describe("FileTypeSchema", () => {
  test("accepts the 6 canonical values 1..6", () => {
    for (const v of [1, 2, 3, 4, 5, 6]) {
      expect(FileTypeSchema.safeParse(v).success).toBe(true);
    }
  });

  test("rejects 0 and 7", () => {
    expect(FileTypeSchema.safeParse(0).success).toBe(false);
    expect(FileTypeSchema.safeParse(7).success).toBe(false);
  });

  test("rejects string representations", () => {
    expect(FileTypeSchema.safeParse("1").success).toBe(false);
  });

  test("inferred type is usable", () => {
    const v: FileType = 3;
    expect(v).toBe(3);
  });
});

describe("FileCreateTypeSchema", () => {
  test("accepts the 3 canonical values 1, 3, 4 (folder/doc/sheet)", () => {
    for (const v of [1, 3, 4]) {
      expect(FileCreateTypeSchema.safeParse(v).success).toBe(true);
    }
  });

  test("rejects 2 (regular file — must use file_upload)", () => {
    expect(FileCreateTypeSchema.safeParse(2).success).toBe(false);
  });

  test("rejects 5 and 6 (form / slides not creatable)", () => {
    expect(FileCreateTypeSchema.safeParse(5).success).toBe(false);
    expect(FileCreateTypeSchema.safeParse(6).success).toBe(false);
  });

  test("inferred type is usable", () => {
    const v: FileCreateType = 1;
    expect(v).toBe(1);
  });
});

describe("FileStatusSchema", () => {
  test("accepts 1 (normal) and 2 (deleted)", () => {
    expect(FileStatusSchema.safeParse(1).success).toBe(true);
    expect(FileStatusSchema.safeParse(2).success).toBe(true);
  });

  test("rejects 0 and 3", () => {
    expect(FileStatusSchema.safeParse(0).success).toBe(false);
    expect(FileStatusSchema.safeParse(3).success).toBe(false);
  });

  test("inferred type is usable", () => {
    const v: FileStatus = 1;
    expect(v).toBe(1);
  });
});

describe("FileSortTypeSchema", () => {
  test("accepts 1..6 (name/size/mtime asc/desc)", () => {
    for (const v of [1, 2, 3, 4, 5, 6]) {
      expect(FileSortTypeSchema.safeParse(v).success).toBe(true);
    }
  });

  test("rejects 0 and 7", () => {
    expect(FileSortTypeSchema.safeParse(0).success).toBe(false);
    expect(FileSortTypeSchema.safeParse(7).success).toBe(false);
  });

  test("inferred type is usable", () => {
    const v: FileSortType = 5;
    expect(v).toBe(5);
  });
});

describe("FileAuthScopeSchema", () => {
  test("accepts the 5 canonical values 1..5", () => {
    for (const v of [1, 2, 3, 4, 5]) {
      expect(FileAuthScopeSchema.safeParse(v).success).toBe(true);
    }
  });

  test("rejects 0 and 6", () => {
    expect(FileAuthScopeSchema.safeParse(0).success).toBe(false);
    expect(FileAuthScopeSchema.safeParse(6).success).toBe(false);
  });

  test("inferred type is usable", () => {
    const v: FileAuthScope = 2;
    expect(v).toBe(2);
  });
});

describe("ShareUrlAuthSchema", () => {
  test("accepts the 5 canonical values 1, 2, 4, 5, 200", () => {
    for (const v of [1, 2, 4, 5, 200]) {
      expect(ShareUrlAuthSchema.safeParse(v).success).toBe(true);
    }
  });

  test("rejects 3 (not in ShareUrlAuth set)", () => {
    expect(ShareUrlAuthSchema.safeParse(3).success).toBe(false);
  });

  test("rejects 100 and 201", () => {
    expect(ShareUrlAuthSchema.safeParse(100).success).toBe(false);
    expect(ShareUrlAuthSchema.safeParse(201).success).toBe(false);
  });

  test("inferred type is usable", () => {
    const v: ShareUrlAuth = 200;
    expect(v).toBe(200);
  });
});

describe("SpaceSecureSettingSchema", () => {
  const canonical = {
    enable_watermark: false,
    add_member_only_admin: false,
    enable_share_url: true,
    share_url_no_approve: false,
    share_url_no_approve_default_auth: 1,
    enable_share_external: true,
    enable_share_external_admin: false,
    enable_space_add_external_member: true,
    enable_space_add_external_member_admin: false,
    enable_confidential_mode: false,
    default_file_scope: 1 as const,
    create_file_only_admin: false,
  };

  test("accepts spec-canonical object", () => {
    expect(SpaceSecureSettingSchema.safeParse(canonical).success).toBe(true);
  });

  test("accepts default_file_scope 2", () => {
    expect(
      SpaceSecureSettingSchema.safeParse({ ...canonical, default_file_scope: 2 }).success
    ).toBe(true);
  });

  test("rejects default_file_scope outside {1,2}", () => {
    expect(
      SpaceSecureSettingSchema.safeParse({ ...canonical, default_file_scope: 3 }).success
    ).toBe(false);
  });

  test("rejects share_url_no_approve_default_auth not in ShareUrlAuth set", () => {
    expect(
      SpaceSecureSettingSchema.safeParse({
        ...canonical,
        share_url_no_approve_default_auth: 3,
      }).success
    ).toBe(false);
  });

  test("accepts share_url_no_approve_default_auth = 200", () => {
    expect(
      SpaceSecureSettingSchema.safeParse({
        ...canonical,
        share_url_no_approve_default_auth: 200,
      }).success
    ).toBe(true);
  });

  test("rejects missing required boolean fields", () => {
    const { enable_watermark: _, ...incomplete } = canonical;
    expect(SpaceSecureSettingSchema.safeParse(incomplete).success).toBe(false);
  });

  test("inferred type is usable", () => {
    const v: SpaceSecureSetting = canonical;
    expect(v.default_file_scope).toBe(1);
  });
});
