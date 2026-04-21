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
