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

// ============================================================================
// doc_edit_sheet batch operations (spec §4.4 lines 3502-3652)
// ============================================================================

export const DOC_EDIT_SHEET_BATCH_LIMIT = 5;
export const SHEET_UPDATE_RANGE_MAX_ROWS = 1000;
export const SHEET_UPDATE_RANGE_MAX_COLS = 200;
export const SHEET_UPDATE_RANGE_MAX_CELLS = 10_000;
export const SHEET_ADD_SHEET_MAX_COLS = 200;
export const SHEET_ADD_SHEET_MAX_CELLS = 10_000;

export const SheetDimensionSchema = z.enum(["ROW", "COLUMN"]);
export type SheetDimension = z.infer<typeof SheetDimensionSchema>;

export const AddSheetRequestSchema = z
  .object({
    title: z.string().min(1),
    row_count: z.number().int().positive(),
    column_count: z.number().int().positive().max(SHEET_ADD_SHEET_MAX_COLS),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.row_count * val.column_count > SHEET_ADD_SHEET_MAX_CELLS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `row_count * column_count must be <= ${SHEET_ADD_SHEET_MAX_CELLS} (got ${val.row_count * val.column_count})`,
        path: [],
      });
    }
  });
export type AddSheetRequestData = z.infer<typeof AddSheetRequestSchema>;

export const DeleteSheetRequestSchema = z
  .object({ sheet_id: z.string().min(1) })
  .strict();
export type DeleteSheetRequestData = z.infer<typeof DeleteSheetRequestSchema>;

// GridData shape is passthrough — structure mirrors doc_get_sheet_range_data
// response (shared with UpdateRangeRequest.grid_data per spec §4.4 line 3427).
// Cell-level validation is deferred to the caller; the tool handler checks
// aggregate limits (rows <= 1000, cols <= 200, cells <= 10_000) on the
// grid_data.rows shape via superRefine.
export const GridDataSchema = z
  .object({
    start_row: z.number().int().nonnegative(),
    start_column: z.number().int().nonnegative(),
    rows: z.array(z.record(z.unknown())).max(SHEET_UPDATE_RANGE_MAX_ROWS),
  })
  .passthrough()
  .superRefine((val, ctx) => {
    // Report EVERY oversize row (not just the first) so callers see all
    // offending row indices in a single parse pass; skip the aggregate cell
    // tally if any row was oversize (the per-row cap error is actionable
    // on its own, aggregate would be noise).
    let anyOversize = false;
    let totalCells = 0;
    for (let i = 0; i < val.rows.length; i++) {
      const row = val.rows[i];
      const values = (row as { values?: unknown[] } | undefined)?.values;
      if (!Array.isArray(values)) continue;
      if (values.length > SHEET_UPDATE_RANGE_MAX_COLS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `row values length must be <= ${SHEET_UPDATE_RANGE_MAX_COLS} (got ${values.length})`,
          path: ["rows", i, "values"],
        });
        anyOversize = true;
        continue;
      }
      totalCells += values.length;
    }
    if (!anyOversize && totalCells > SHEET_UPDATE_RANGE_MAX_CELLS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `grid_data total cells must be <= ${SHEET_UPDATE_RANGE_MAX_CELLS} (got ${totalCells})`,
        path: [],
      });
    }
  });

export const UpdateRangeRequestSchema = z
  .object({
    sheet_id: z.string().min(1),
    grid_data: GridDataSchema,
  })
  .strict();
export type UpdateRangeRequestData = z.infer<typeof UpdateRangeRequestSchema>;

export const DeleteDimensionRequestSchema = z
  .object({
    sheet_id: z.string().min(1),
    dimension: SheetDimensionSchema,
    start_index: z.number().int().positive(),
    end_index: z.number().int().positive(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.end_index <= val.start_index) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `end_index must be strictly greater than start_index (half-open [start, end); got start=${val.start_index}, end=${val.end_index})`,
        path: [],
      });
    }
  });
export type DeleteDimensionRequestData = z.infer<typeof DeleteDimensionRequestSchema>;

export const SheetUpdateRequestSchema = z.union([
  z.object({ add_sheet_request: AddSheetRequestSchema }).strict(),
  z.object({ delete_sheet_request: DeleteSheetRequestSchema }).strict(),
  z.object({ update_range_request: UpdateRangeRequestSchema }).strict(),
  z.object({ delete_dimension_request: DeleteDimensionRequestSchema }).strict(),
]);
export type SheetUpdateRequest = z.infer<typeof SheetUpdateRequestSchema>;

export const DocEditSheetRequestsFieldSchema = z
  .array(SheetUpdateRequestSchema)
  .min(1)
  .max(DOC_EDIT_SHEET_BATCH_LIMIT);
