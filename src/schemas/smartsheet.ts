import { z } from "zod";

// ============================================================================
// SmartSheet — FieldType (25 values, specs.md §4.4 line 4188)
// Note: tasks.md T-E.1 brief says "24-value" but the authoritative spec lists 25.
// ============================================================================

export const FieldTypeSchema = z.enum([
  "FIELD_TYPE_TEXT",
  "FIELD_TYPE_NUMBER",
  "FIELD_TYPE_CHECKBOX",
  "FIELD_TYPE_DATE_TIME",
  "FIELD_TYPE_IMAGE",
  "FIELD_TYPE_ATTACHMENT",
  "FIELD_TYPE_USER",
  "FIELD_TYPE_URL",
  "FIELD_TYPE_SELECT",
  "FIELD_TYPE_SINGLE_SELECT",
  "FIELD_TYPE_CREATED_USER",
  "FIELD_TYPE_MODIFIED_USER",
  "FIELD_TYPE_CREATED_TIME",
  "FIELD_TYPE_MODIFIED_TIME",
  "FIELD_TYPE_PROGRESS",
  "FIELD_TYPE_PHONE_NUMBER",
  "FIELD_TYPE_EMAIL",
  "FIELD_TYPE_REFERENCE",
  "FIELD_TYPE_LOCATION",
  "FIELD_TYPE_FORMULA",
  "FIELD_TYPE_CURRENCY",
  "FIELD_TYPE_WWGROUP",
  "FIELD_TYPE_AUTONUMBER",
  "FIELD_TYPE_PERCENTAGE",
  "FIELD_TYPE_BARCODE",
]);
export type FieldType = z.infer<typeof FieldTypeSchema>;

// ============================================================================
// Write-side FieldType subset: excludes read-only FIELD_TYPE_FORMULA
// (spec §4.4 line 4527 "FIELD_TYPE_FORMULA read-only and rejected here")
// ============================================================================

export const WriteFieldTypeSchema = z.enum([
  "FIELD_TYPE_TEXT",
  "FIELD_TYPE_NUMBER",
  "FIELD_TYPE_CHECKBOX",
  "FIELD_TYPE_DATE_TIME",
  "FIELD_TYPE_IMAGE",
  "FIELD_TYPE_ATTACHMENT",
  "FIELD_TYPE_USER",
  "FIELD_TYPE_URL",
  "FIELD_TYPE_SELECT",
  "FIELD_TYPE_SINGLE_SELECT",
  "FIELD_TYPE_CREATED_USER",
  "FIELD_TYPE_MODIFIED_USER",
  "FIELD_TYPE_CREATED_TIME",
  "FIELD_TYPE_MODIFIED_TIME",
  "FIELD_TYPE_PROGRESS",
  "FIELD_TYPE_PHONE_NUMBER",
  "FIELD_TYPE_EMAIL",
  "FIELD_TYPE_REFERENCE",
  "FIELD_TYPE_LOCATION",
  // FIELD_TYPE_FORMULA intentionally excluded (read-only)
  "FIELD_TYPE_CURRENCY",
  "FIELD_TYPE_WWGROUP",
  "FIELD_TYPE_AUTONUMBER",
  "FIELD_TYPE_PERCENTAGE",
  "FIELD_TYPE_BARCODE",
]);
export type WriteFieldType = z.infer<typeof WriteFieldTypeSchema>;

// Per-type property subtrees are documented in spec §4.4 per-type table
// (NumberFieldProperty / CheckboxFieldProperty / etc., 18 variants). The MCP
// layer passes these through as opaque subtrees — WeCom validates shape
// consistency server-side against the owning field_type. AddField bundles
// field_title + field_type + zero-or-one property_* subtree.
export const AddFieldSchema = z
  .object({
    field_title: z.string().min(1),
    field_type: WriteFieldTypeSchema,
  })
  .passthrough();
export type AddField = z.infer<typeof AddFieldSchema>;

// UpdateField — requires field_id + field_type (must match existing, immutable)
// + optional field_title + optional property_* subtree. Handler enforces
// "at-least-one of field_title / property_*" rule. Property subtrees are
// passthrough (same rationale as AddField).
export const UpdateFieldSchema = z
  .object({
    field_id: z.string().min(1),
    field_type: WriteFieldTypeSchema,
    field_title: z.string().min(1).optional(),
  })
  .passthrough();
export type UpdateField = z.infer<typeof UpdateFieldSchema>;

// Detects whether an UpdateField entry has at least one property_* key or a
// field_title. Used by doc_smartsheet_update_fields handler to enforce the
// "at least one of field_title or property_*" constraint (spec §4.4 L4574).
export function hasAnyFieldMutation(entry: Record<string, unknown>): boolean {
  if (entry.field_title !== undefined) return true;
  for (const k of Object.keys(entry)) {
    if (k.startsWith("property_") && entry[k] !== undefined) return true;
  }
  return false;
}

// ============================================================================
// Smartsheet record batch limits (spec §4.4 lines 4658-4661)
// ============================================================================

export const SMARTSHEET_RECORD_BATCH_SOFT_LIMIT = 500;

// Add-side record: no record_id (server assigns). values is keyed by field
// title or field_id per the owning request's key_type. The inner shape is
// Record<string, unknown> — CellValue variants are spec §4.4 lines 3752-3849
// with the discriminator sitting OUTSIDE the payload (on the owning field's
// field_type) so we cannot runtime-validate shape consistency at the MCP
// layer; WeCom validates server-side.
export const AddRecordSchema = z.object({
  values: z.record(z.unknown()),
});
export type AddRecord = z.infer<typeof AddRecordSchema>;

// Update-side record: has record_id; same values semantics as AddRecord.
export const CommonRecordSchema = z.object({
  record_id: z.string().min(1),
  values: z.record(z.unknown()),
});
export type CommonRecord = z.infer<typeof CommonRecordSchema>;

// ============================================================================
// ViewType (5 values, specs.md §4.4 line 4013)
// ============================================================================

export const ViewTypeSchema = z.enum([
  "VIEW_TYPE_GRID",
  "VIEW_TYPE_KANBAN",
  "VIEW_TYPE_GALLERY",
  "VIEW_TYPE_GANTT",
  "VIEW_TYPE_CALENDAR",
]);
export type ViewType = z.infer<typeof ViewTypeSchema>;

// ============================================================================
// CellValue sub-types (specs.md §4.4 lines 3766-3849)
// ============================================================================

export const CellTextValueSchema = z.object({
  type: z.enum(["text", "url"]),
  text: z.string(),
  link: z.string().optional(),
});
export type CellTextValue = z.infer<typeof CellTextValueSchema>;

export const CellImageValueSchema = z.object({
  id: z.string(),
  title: z.string(),
  image_url: z.string(),
  width: z.number().int(),
  height: z.number().int(),
});
export type CellImageValue = z.infer<typeof CellImageValueSchema>;

// Attachment file_type — 9 canonical strings per specs.md §4.4 line 3794.
export const CellAttachmentFileTypeSchema = z.enum([
  "Folder",
  "Wedrive",
  "30",
  "50",
  "51",
  "52",
  "54",
  "55",
  "70",
]);
export type CellAttachmentFileType = z.infer<typeof CellAttachmentFileTypeSchema>;

export const CellAttachmentValueSchema = z
  .object({
    name: z.string(),
    size: z.number().int(),
    file_ext: z.string(),
    file_id: z.string(),
    file_url: z.string(),
    file_type: CellAttachmentFileTypeSchema,
    doc_type: z.enum(["1", "2"]),
  })
  .passthrough();
export type CellAttachmentValue = z.infer<typeof CellAttachmentValueSchema>;

// CellUserIdType: 0..6, see specs.md §4.4 line 3814
export const CellUserIdTypeSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
]);
export type CellUserIdType = z.infer<typeof CellUserIdTypeSchema>;

export const CellUserValueSchema = z
  .object({
    user_id: z.string().optional(),
    tmp_external_userid: z.string().optional(),
    agentid: z.number().optional(),
    id_type: CellUserIdTypeSchema.optional(),
  })
  .passthrough();
export type CellUserValue = z.infer<typeof CellUserValueSchema>;

export const CellUrlValueSchema = z.object({
  type: z.literal("url"),
  text: z.string(),
  link: z.string(),
});
export type CellUrlValue = z.infer<typeof CellUrlValueSchema>;

export const CellOptionSchema = z.object({
  id: z.string().optional(),
  style: z.number().int().min(1).max(27).optional(),
  text: z.string().optional(),
});
export type CellOption = z.infer<typeof CellOptionSchema>;

export const CellLocationValueSchema = z.object({
  source_type: z.literal(1),
  id: z.string(),
  latitude: z.string(),
  longitude: z.string(),
  title: z.string(),
});
export type CellLocationValue = z.infer<typeof CellLocationValueSchema>;

export const CellAutoNumberValueSchema = z.object({
  seq: z.string(),
  text: z.string(),
});
export type CellAutoNumberValue = z.infer<typeof CellAutoNumberValueSchema>;

// ============================================================================
// CellValue discriminated union (12 variants, specs.md §4.4 line 3752)
// Discriminator: FieldType (variant selected by the owning field's type).
// Per spec each variant is "naked" without a wrapper — zod can match by shape.
// ============================================================================

export const CellValueSchema = z.union([
  z.array(CellTextValueSchema), // FIELD_TYPE_TEXT
  z.array(CellImageValueSchema), // FIELD_TYPE_IMAGE
  z.array(CellAttachmentValueSchema), // FIELD_TYPE_ATTACHMENT
  z.array(CellUserValueSchema), // FIELD_TYPE_USER
  z.array(CellUrlValueSchema), // FIELD_TYPE_URL
  z.array(CellOptionSchema), // FIELD_TYPE_SELECT / SINGLE_SELECT
  z.array(CellLocationValueSchema), // FIELD_TYPE_LOCATION (length <= 1)
  z.array(CellAutoNumberValueSchema), // FIELD_TYPE_AUTONUMBER (read-only)
  z.array(z.string()), // FIELD_TYPE_REFERENCE (read-only record IDs)
  z.number(), // FIELD_TYPE_NUMBER / PROGRESS / CURRENCY / PERCENTAGE
  z.boolean(), // FIELD_TYPE_CHECKBOX
  z.string(), // FIELD_TYPE_DATE_TIME (Unix ms as string) / PHONE_NUMBER / EMAIL / BARCODE
]);
export type CellValue = z.infer<typeof CellValueSchema>;

// ============================================================================
// CellValueKeyType — discriminator for get_records key encoding
// (specs.md §4.4 line 3717; used to select which cell sub-shape to parse)
// ============================================================================

export const CellValueKeyTypeSchema = z.enum([
  "CELL_VALUE_KEY_TYPE_FIELD_ID",
  "CELL_VALUE_KEY_TYPE_FIELD_TITLE",
]);
export type CellValueKeyType = z.infer<typeof CellValueKeyTypeSchema>;

// ============================================================================
// Content-permission enums (specs.md §4.4 lines 4966-5001)
// ============================================================================

export const ContentRuleTypeSchema = z.union([z.literal(1), z.literal(2)]);
export type ContentRuleType = z.infer<typeof ContentRuleTypeSchema>;

export const SheetPrivSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
export type SheetPriv = z.infer<typeof SheetPrivSchema>;

export const FieldRangeTypeSchema = z.union([z.literal(1), z.literal(2)]);
export type FieldRangeType = z.infer<typeof FieldRangeTypeSchema>;

export const RecordRangeTypeSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);
export type RecordRangeType = z.infer<typeof RecordRangeTypeSchema>;

export const ContentRecordOperSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
]);
export type ContentRecordOper = z.infer<typeof ContentRecordOperSchema>;

export const OtherPrivSchema = z.union([z.literal(1), z.literal(2)]);
export type OtherPriv = z.infer<typeof OtherPrivSchema>;

// ============================================================================
// View conditional-property shapes (spec §4.4 lines 4020-4030)
// Both GanttViewProperty and CalendarViewProperty share the same shape
// (start_date_field_id + end_date_field_id, both must reference
// FIELD_TYPE_DATE_TIME fields — enforced server-side, pre-flight via
// doc_smartsheet_get_fields).
// ============================================================================

export const DateRangeViewPropertySchema = z
  .object({
    start_date_field_id: z.string().min(1),
    end_date_field_id: z.string().min(1),
  })
  .strict();
export type DateRangeViewProperty = z.infer<typeof DateRangeViewPropertySchema>;
