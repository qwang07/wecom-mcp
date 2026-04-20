import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  AUTH_ALLOWED_DOC_DEPT,
  AUTH_ALLOWED_DOC_MEMBER,
  AUTH_ALLOWED_FILE_ACL_ADD,
  AUTH_ALLOWED_FILE_SETTING,
  AUTH_ALLOWED_SPACE_ACL_ADD,
  AUTH_ALLOWED_SPACE_CREATE,
  conditionalEnumRefinement,
  deprecatedFieldsWarning,
  exclusiveFieldsRefinement,
  validateAuthValue,
  xorRefinement,
} from "../../../src/util/validators";

describe("xorRefinement", () => {
  const schema = z
    .object({ a: z.string().optional(), b: z.string().optional() })
    .superRefine(xorRefinement(["a", "b"]));

  test("accepts exactly one present", () => {
    expect(schema.safeParse({ a: "x" }).success).toBe(true);
    expect(schema.safeParse({ b: "y" }).success).toBe(true);
  });

  test("rejects both present", () => {
    expect(schema.safeParse({ a: "x", b: "y" }).success).toBe(false);
  });

  test("rejects neither present", () => {
    expect(schema.safeParse({}).success).toBe(false);
  });

  test("treats null as 'provided' — { a:'x', b:null } rejected", () => {
    const nullableSchema = z
      .object({
        a: z.string().nullable().optional(),
        b: z.string().nullable().optional(),
      })
      .superRefine(xorRefinement(["a", "b"]));
    expect(nullableSchema.safeParse({ a: "x", b: null }).success).toBe(false);
    expect(nullableSchema.safeParse({ a: null }).success).toBe(true);
    expect(nullableSchema.safeParse({ a: undefined, b: undefined }).success).toBe(false);
  });
});

describe("auth matrices", () => {
  test("match spec §2.8.3 values exactly", () => {
    expect([...AUTH_ALLOWED_SPACE_CREATE]).toEqual([1, 4, 7]);
    expect([...AUTH_ALLOWED_SPACE_ACL_ADD]).toEqual([1, 7]);
    expect([...AUTH_ALLOWED_FILE_ACL_ADD]).toEqual([1]);
    expect([...AUTH_ALLOWED_FILE_SETTING]).toEqual([1, 4]);
    expect([...AUTH_ALLOWED_DOC_MEMBER]).toEqual([1, 2, 7]);
    expect([...AUTH_ALLOWED_DOC_DEPT]).toEqual([1, 2]);
  });
});

describe("validateAuthValue", () => {
  test("passes when auth is in allowed set", () => {
    expect(() => validateAuthValue(4, AUTH_ALLOWED_SPACE_CREATE, "space_create")).not.toThrow();
  });

  test("throws when auth not allowed", () => {
    expect(() => validateAuthValue(4, AUTH_ALLOWED_SPACE_ACL_ADD, "space_acl_add")).toThrow(
      /space_acl_add/
    );
  });
});

describe("conditionalEnumRefinement", () => {
  const schema = z
    .object({ oper: z.number(), fill_out_auth: z.number() })
    .superRefine(
      conditionalEnumRefinement<{ oper: number; fill_out_auth: number }>([
        {
          when: (v) => v.oper === 2,
          field: "fill_out_auth",
          allowed: [0, 1],
          message: "when oper=2, fill_out_auth must be 0 or 1",
        },
      ])
    );

  test("rule does not trigger when when() is false", () => {
    expect(schema.safeParse({ oper: 1, fill_out_auth: 4 }).success).toBe(true);
  });

  test("rule accepts allowed value when when() true", () => {
    expect(schema.safeParse({ oper: 2, fill_out_auth: 1 }).success).toBe(true);
  });

  test("rule rejects disallowed value when when() true", () => {
    const r = schema.safeParse({ oper: 2, fill_out_auth: 4 });
    expect(r.success).toBe(false);
  });
});

describe("exclusiveFieldsRefinement", () => {
  const schema = z
    .object({ docid: z.string().optional(), formid: z.string().optional() })
    .superRefine(exclusiveFieldsRefinement(["formid"]));

  test("accepts when forbidden absent", () => {
    expect(schema.safeParse({ docid: "d" }).success).toBe(true);
  });

  test("rejects when forbidden present", () => {
    expect(schema.safeParse({ docid: "d", formid: "f" }).success).toBe(false);
  });

  test("when predicate gates the check", () => {
    const gated = z
      .object({ a: z.number(), b: z.string().optional() })
      .superRefine(exclusiveFieldsRefinement(["b"], (v) => (v as { a: number }).a === 1));
    expect(gated.safeParse({ a: 1, b: "x" }).success).toBe(false);
    expect(gated.safeParse({ a: 2, b: "x" }).success).toBe(true);
  });

  test("treats null as 'provided' — { a:1, b:null } rejected", () => {
    const nullable = z
      .object({ a: z.number(), b: z.string().nullable().optional() })
      .superRefine(exclusiveFieldsRefinement(["b"]));
    expect(nullable.safeParse({ a: 1, b: null }).success).toBe(false);
    expect(nullable.safeParse({ a: 1 }).success).toBe(true);
    expect(nullable.safeParse({ a: 1, b: undefined }).success).toBe(true);
  });
});

describe("deprecatedFieldsWarning", () => {
  test("warns when deprecated field present", () => {
    const warn = deprecatedFieldsWarning(["type"], "use userid instead");
    const msgs: string[] = [];
    const orig = console.warn;
    console.warn = (...a: unknown[]) => msgs.push(a.map(String).join(" "));
    try {
      warn({ type: "foo", userid: "u1" });
    } finally {
      console.warn = orig;
    }
    expect(msgs.length).toBe(1);
    expect(msgs[0]).toContain("type");
    expect(msgs[0]).toContain("use userid instead");
  });

  test("silent when deprecated field absent", () => {
    const warn = deprecatedFieldsWarning(["type"], "use userid instead");
    const msgs: string[] = [];
    const orig = console.warn;
    console.warn = (...a: unknown[]) => msgs.push(a.map(String).join(" "));
    try {
      warn({ userid: "u1" });
    } finally {
      console.warn = orig;
    }
    expect(msgs.length).toBe(0);
  });
});
