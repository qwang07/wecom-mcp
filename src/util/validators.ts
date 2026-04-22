import type { z } from "zod";

export const AUTH_ALLOWED_SPACE_CREATE = [1, 4, 7] as const;
export const AUTH_ALLOWED_SPACE_ACL_ADD = [1, 7] as const;
export const AUTH_ALLOWED_FILE_ACL_ADD = [1] as const;
export const AUTH_ALLOWED_FILE_SETTING = [1, 4] as const;
// Note: Doc-side auth enums (DocAuth {1,2,7} / DocCorpAuth {1,2}) live in
// src/schemas/auth.ts as zod unions (DocAuthSchema / DocCorpAuthSchema) — Phase E
// tool handlers consume the schemas directly instead of going through
// validateAuthValue. No AUTH_ALLOWED_DOC_* constants here.

// null counts as "field provided" — only undefined / missing counts as absent.
// See spec §2.8.3 "Null vs undefined semantics".
export function xorRefinement(
  keys: string[]
): (val: object, ctx: z.RefinementCtx) => void {
  return (val, ctx) => {
    const record = val as Record<string, unknown>;
    const present = keys.filter((k) => record[k] !== undefined);
    if (present.length !== 1) {
      ctx.addIssue({
        code: "custom",
        message: `Exactly one of [${keys.join(", ")}] must be provided (got ${present.length})`,
        path: [],
      });
    }
  };
}

export function validateAuthValue(
  auth: number,
  allowed: readonly number[],
  endpoint: string
): void {
  if (!allowed.includes(auth)) {
    throw new Error(
      `Invalid auth value ${auth} for endpoint ${endpoint}; allowed: ${[...allowed].join(", ")}`
    );
  }
}

export interface ConditionalEnumRule<T extends object> {
  when: (val: T) => boolean;
  field: keyof T & string;
  allowed: readonly unknown[];
  message: string;
}

export function conditionalEnumRefinement<T extends object>(
  rules: ConditionalEnumRule<T>[]
): (val: T, ctx: z.RefinementCtx) => void {
  return (val, ctx) => {
    for (const rule of rules) {
      if (!rule.when(val)) continue;
      const current = (val as Record<string, unknown>)[rule.field];
      if (!rule.allowed.includes(current)) {
        ctx.addIssue({ code: "custom", message: rule.message, path: [rule.field] });
      }
    }
  };
}

// null counts as "field provided" — only undefined / missing counts as absent.
// See spec §2.8.3 "Null vs undefined semantics".
export function exclusiveFieldsRefinement(
  forbiddenFields: string[],
  when?: (val: object) => boolean
): (val: object, ctx: z.RefinementCtx) => void {
  return (val, ctx) => {
    if (when && !when(val)) return;
    const record = val as Record<string, unknown>;
    for (const field of forbiddenFields) {
      if (record[field] !== undefined) {
        ctx.addIssue({
          code: "custom",
          message: `Field '${field}' is not allowed in this request`,
          path: [field],
        });
      }
    }
  };
}

export function deprecatedFieldsWarning(
  deprecatedFields: string[],
  replacementHint: string
): (val: object) => void {
  return (val) => {
    const record = val as Record<string, unknown>;
    const present = deprecatedFields.filter(
      (f) => record[f] !== undefined && record[f] !== null
    );
    if (present.length > 0) {
      console.warn(
        `[deprecated] fields [${present.join(", ")}] are deprecated. ${replacementHint}`
      );
    }
  };
}
