import { describe, expect, test } from "bun:test";
import {
  AlignmentTypeSchema,
  DocNodeTypeSchema,
  DocTypeSchema,
  PageOrientationSchema,
} from "../../../src/schemas/doc";

describe("DocTypeSchema", () => {
  test("accepts 3 / 4 / 10", () => {
    for (const v of [3, 4, 10]) {
      expect(DocTypeSchema.safeParse(v).success).toBe(true);
    }
  });

  test("rejects 0 / 2 / 5 / 20", () => {
    for (const v of [0, 2, 5, 20]) {
      expect(DocTypeSchema.safeParse(v).success).toBe(false);
    }
  });

  test("rejects string form", () => {
    expect(DocTypeSchema.safeParse("3").success).toBe(false);
  });
});

describe("DocNodeTypeSchema", () => {
  test("accepts the 9 canonical variants", () => {
    for (const t of [
      "Document",
      "MainStory",
      "Section",
      "Paragraph",
      "Table",
      "TableRow",
      "TableCell",
      "Text",
      "Drawing",
    ]) {
      expect(DocNodeTypeSchema.safeParse(t).success).toBe(true);
    }
  });

  test("rejects unknown variant", () => {
    expect(DocNodeTypeSchema.safeParse("Image").success).toBe(false);
  });
});

describe("Opaque passthrough enums (AlignmentType / PageOrientation)", () => {
  test("accept any string (lenient forward-compat by design)", () => {
    // These enums are opaque to MCP — spec says values are off-limits to parse
    expect(AlignmentTypeSchema.safeParse("ALIGNMENT_TYPE_CENTER").success).toBe(true);
    expect(AlignmentTypeSchema.safeParse("ALIGNMENT_TYPE_FUTURE_VALUE").success).toBe(true);
    expect(PageOrientationSchema.safeParse("PAGE_ORIENTATION_PORTRAIT").success).toBe(true);
  });

  test("reject non-string", () => {
    expect(AlignmentTypeSchema.safeParse(1).success).toBe(false);
  });
});
