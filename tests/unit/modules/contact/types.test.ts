import { describe, expect, test } from "bun:test";
import {
  DepartmentSchema,
  UserSchema,
  UserStatusSchema,
  type Department,
  type User,
} from "../../../../src/modules/contact/api/types";

describe("DepartmentSchema", () => {
  const canonical: Department = {
    id: 2,
    name: "研发部",
    name_en: "R&D",
    department_leader: ["u-leader"],
    parentid: 1,
    order: 100,
  };

  test("accepts canonical department", () => {
    expect(DepartmentSchema.safeParse(canonical).success).toBe(true);
  });

  test("rejects missing id", () => {
    const { id: _, ...rest } = canonical;
    expect(DepartmentSchema.safeParse(rest).success).toBe(false);
  });

  test("rejects department_leader with non-string", () => {
    expect(
      DepartmentSchema.safeParse({ ...canonical, department_leader: [1] }).success,
    ).toBe(false);
  });

  test("inferred type usable", () => {
    const d: Department = canonical;
    expect(d.parentid).toBe(1);
  });
});

describe("UserStatusSchema", () => {
  test("accepts 1, 2, 4, 5", () => {
    for (const v of [1, 2, 4, 5]) {
      expect(UserStatusSchema.safeParse(v).success).toBe(true);
    }
  });

  test("rejects 0, 3, 6", () => {
    for (const v of [0, 3, 6]) {
      expect(UserStatusSchema.safeParse(v).success).toBe(false);
    }
  });
});

describe("UserSchema", () => {
  const canonical: User = {
    userid: "u-alice",
    name: "Alice",
    department: [1, 2],
    order: [100, 50],
    is_leader_in_dept: [0, 1],
    direct_leader: ["u-bob"],
    main_department: 1,
    status: 1,
  };

  test("accepts canonical user", () => {
    expect(UserSchema.safeParse(canonical).success).toBe(true);
  });

  test("main_department is optional", () => {
    const { main_department: _, ...rest } = canonical;
    expect(UserSchema.safeParse(rest).success).toBe(true);
  });

  test("passthrough keeps unknown privacy fields (stripUserPrivacy will remove at handler layer)", () => {
    const withPrivacy = {
      ...canonical,
      mobile: "13800000000",
      email: "a@b.com",
      avatar: "http://x/a.png",
    };
    const parsed = UserSchema.safeParse(withPrivacy);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      // passthrough keeps them — handler must strip
      expect((parsed.data as unknown as { mobile?: string }).mobile).toBe("13800000000");
    }
  });

  test("rejects missing userid", () => {
    const { userid: _, ...rest } = canonical;
    expect(UserSchema.safeParse(rest).success).toBe(false);
  });

  test("rejects status=3", () => {
    expect(UserSchema.safeParse({ ...canonical, status: 3 }).success).toBe(false);
  });
});
