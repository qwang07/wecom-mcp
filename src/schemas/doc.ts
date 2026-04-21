import { z } from "zod";

// ============================================================================
// Doc — top-level DocType (used by doc_create / get_info / share)
// ============================================================================

export const DocTypeSchema = z.union([z.literal(3), z.literal(4), z.literal(10)]);
export type DocType = z.infer<typeof DocTypeSchema>;
// 3 = 文档 (document), 4 = 表格 (spreadsheet), 10 = 智能表格 (smartsheet)

// ============================================================================
// Doc content AST node types (doc_get_content read-side)
// 9-value enum per specs.md §4.4 line 3014.
// ============================================================================

export const DocNodeTypeSchema = z.enum([
  "Document",
  "MainStory",
  "Section",
  "Paragraph",
  "Table",
  "TableRow",
  "TableCell",
  "Text",
  "Drawing",
]);
export type DocNodeType = z.infer<typeof DocNodeTypeSchema>;

// ============================================================================
// Node-property enums — OPAQUE passthrough.
// Per specs.md §4.4 line 3039: these enum values are opaque to the MCP layer;
// doc_get_content is read-side passthrough and the MCP server does not
// construct or switch on them. Full value lists live in WeCom's official docs.
// Implemented as lenient z.string() so forward-compat extras flow through.
// ============================================================================

export const AlignmentTypeSchema = z.string(); // ALIGNMENT_TYPE_{UNSPECIFIED|CENTER|BOTH|DISTRIBUTE|LEFT|RIGHT}
export type AlignmentType = z.infer<typeof AlignmentTypeSchema>;

export const TextDirectionSchema = z.string(); // TEXT_DIRECTION_{UNSPECIFIED|RIGHT_TO_LEFT|LEFT_TO_RIGHT}
export type TextDirection = z.infer<typeof TextDirectionSchema>;

export const PageOrientationSchema = z.string(); // PAGE_ORIENTATION_{UNSPECIFIED|PORTRAIT|LANDSCAPE}
export type PageOrientation = z.infer<typeof PageOrientationSchema>;

export const LineSpacingRuleSchema = z.string(); // LINE_SPACING_RULE_{UNSPECIFIED|AUTO|EXACT|AT_LEAST}
export type LineSpacingRule = z.infer<typeof LineSpacingRuleSchema>;

export const TextVerticalAlignSchema = z.string(); // RUN_VERTICAL_ALIGN_{UNSPECIFIED|BASELINE|SUPER_SCRIPT|SUB_SCRIPT}
export type TextVerticalAlign = z.infer<typeof TextVerticalAlignSchema>;

export const TableHorizontalAlignmentTypeSchema = z.string(); // TABLE_HORIZONTAL_ALIGNMENT_TYPE_{UNSPECIFIED|CENTER|LEFT|START}
export type TableHorizontalAlignmentType = z.infer<typeof TableHorizontalAlignmentTypeSchema>;

export const TableLayoutTypeSchema = z.string(); // TABLE_LAYOUT_TYPE_{UNSPECIFIED|FIXED|AUTO_FIT}
export type TableLayoutType = z.infer<typeof TableLayoutTypeSchema>;

export const VerticalAlignmentSchema = z.string(); // VERTICAL_ALIGNMENT_{UNSPECIFIED|TOP|CENTER|BOTH|BOTTOM}
export type VerticalAlignment = z.infer<typeof VerticalAlignmentSchema>;

export const AddonSourceTypeSchema = z.string(); // ADDON_SOURCE_TYPE_{UNSPECIFIED|NONE|LATEX|SIGN|SIGN_BAR}
export type AddonSourceType = z.infer<typeof AddonSourceTypeSchema>;

export const RelativeFromHorizontalSchema = z.string(); // RELATIVE_FROM_HORIZONTAL_* (9 values per WeCom docs)
export type RelativeFromHorizontal = z.infer<typeof RelativeFromHorizontalSchema>;

export const RelativeFromVerticalSchema = z.string(); // RELATIVE_FROM_VERTICAL_* (9 values per WeCom docs)
export type RelativeFromVertical = z.infer<typeof RelativeFromVerticalSchema>;

export const WrapTextSchema = z.string(); // WRAP_TEXT_{BOTH_UNSPECIFIED|BOTH_SIDES|LEFT|RIGHT|LARGEST}
export type WrapText = z.infer<typeof WrapTextSchema>;

// ============================================================================
// doc_edit_content batch operations (spec §4.4 lines 3213-3370)
// ============================================================================

export const DOC_EDIT_BATCH_LIMIT = 30;
export const DOC_EDIT_RANGES_LIMIT = 10;
export const DOC_EDIT_TABLE_MAX_ROWS = 100;
export const DOC_EDIT_TABLE_MAX_COLS = 60;
export const DOC_EDIT_TABLE_MAX_CELLS = 1000;
const HEX_RRGGBB = /^[0-9A-Fa-f]{6}$/;

export const LocationSchema = z.object({
  index: z.number().int().nonnegative(),
});
export type Location = z.infer<typeof LocationSchema>;

export const RangeSchema = z.object({
  start_index: z.number().int().nonnegative(),
  length: z.number().int().nonnegative(),
});
export type Range = z.infer<typeof RangeSchema>;

export const ReplaceTextSchema = z.object({
  text: z.string(),
  ranges: z.array(RangeSchema).min(1).max(DOC_EDIT_RANGES_LIMIT),
});
export type ReplaceText = z.infer<typeof ReplaceTextSchema>;

export const InsertTextSchema = z.object({
  text: z.string(),
  location: LocationSchema,
});
export type InsertText = z.infer<typeof InsertTextSchema>;

export const DeleteContentSchema = z.object({
  range: RangeSchema,
});
export type DeleteContent = z.infer<typeof DeleteContentSchema>;

export const InsertImageSchema = z.object({
  image_id: z.string().min(1),
  location: LocationSchema,
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});
export type InsertImage = z.infer<typeof InsertImageSchema>;

export const InsertPageBreakSchema = z.object({
  location: LocationSchema,
});
export type InsertPageBreak = z.infer<typeof InsertPageBreakSchema>;

export const InsertTableSchema = z
  .object({
    rows: z.number().int().positive().max(DOC_EDIT_TABLE_MAX_ROWS),
    cols: z.number().int().positive().max(DOC_EDIT_TABLE_MAX_COLS),
    location: LocationSchema,
  })
  .superRefine((val, ctx) => {
    if (val.rows * val.cols > DOC_EDIT_TABLE_MAX_CELLS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `rows * cols must be <= ${DOC_EDIT_TABLE_MAX_CELLS} (got ${val.rows * val.cols})`,
        path: [],
      });
    }
  });
export type InsertTable = z.infer<typeof InsertTableSchema>;

export const InsertParagraphSchema = z.object({
  location: LocationSchema,
});
export type InsertParagraph = z.infer<typeof InsertParagraphSchema>;

// TextPropertySchema is a write-side shape (consumed by UpdateTextProperty in
// doc_edit_content). Using .strict() so LLM typos like `italic` / `font_size` /
// `blod` (spec-documented WeCom mistake) fail parsing loudly rather than
// silently being forwarded to the API.
export const TextPropertySchema = z
  .object({
    bold: z.boolean().optional(),
    color: z.string().regex(HEX_RRGGBB, "must be 6-char hex RRGGBB without #").optional(),
    background_color: z.string().regex(HEX_RRGGBB, "must be 6-char hex RRGGBB without #").optional(),
  })
  .strict();
export type TextProperty = z.infer<typeof TextPropertySchema>;

export const UpdateTextPropertySchema = z.object({
  text_property: TextPropertySchema,
  ranges: z.array(RangeSchema).min(1).max(DOC_EDIT_RANGES_LIMIT),
});
export type UpdateTextProperty = z.infer<typeof UpdateTextPropertySchema>;

// UpdateRequest oneof — exactly one variant key populated per entry.
// Each variant uses .strict() to reject unknown keys, so a payload with
// multiple operation fields fails parsing instead of silently picking one.
export const UpdateRequestSchema = z.union([
  z.object({ replace_text: ReplaceTextSchema }).strict(),
  z.object({ insert_text: InsertTextSchema }).strict(),
  z.object({ delete_content: DeleteContentSchema }).strict(),
  z.object({ insert_image: InsertImageSchema }).strict(),
  z.object({ insert_page_break: InsertPageBreakSchema }).strict(),
  z.object({ insert_table: InsertTableSchema }).strict(),
  z.object({ insert_paragraph: InsertParagraphSchema }).strict(),
  z.object({ update_text_property: UpdateTextPropertySchema }).strict(),
]);
export type UpdateRequest = z.infer<typeof UpdateRequestSchema>;

export const DocEditRequestsFieldSchema = z
  .array(UpdateRequestSchema)
  .min(1)
  .max(DOC_EDIT_BATCH_LIMIT);
