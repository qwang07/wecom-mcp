import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import {
  AddFieldSchema,
  AddRecordSchema,
  CellValueKeyTypeSchema,
  CommonRecordSchema,
  ContentRuleTypeSchema,
  DateRangeViewPropertySchema,
  UpdateFieldSchema,
  ViewTypeSchema,
  hasAnyFieldMutation,
} from "../../../schemas/smartsheet";
import type { SmartsheetApi } from "../api/smartsheet";

export function registerSmartsheetTools(
  server: McpServer,
  smartsheetApi: SmartsheetApi,
): void {
  // ── Sheet operations (T-E.12..15) ──────────────────────────────────────
  server.registerTool(
    "doc_smartsheet_add_sheet",
    {
      description:
        "Add a new (empty) sheet tab to a WeCom smartsheet (doc_type=10). Response returns the generated sheet_id (6-char random ID) — persist it, all downstream smartsheet ops take sheet_id as input. The new sheet has no views, no fields, no records; use doc_smartsheet_add_view / add_fields / add_records to populate it. properties (title/index) are optional — omit for WeCom defaults.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        properties: z
          .object({
            title: z.string().optional().describe("Tab title (optional)"),
            index: z.number().int().nonnegative().optional().describe("Tab position (optional)"),
          })
          .optional()
          .describe("Optional properties; omit to let WeCom assign defaults"),
      },
    },
    wrapToolHandler((args) =>
      smartsheetApi.addSheet({
        docid: args.docid,
        ...(args.properties !== undefined && { properties: args.properties }),
      }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_delete_sheet",
    {
      description:
        "Delete a sub-sheet from a WeCom smartsheet (doc_type=10). IRREVERSIBLE — all views, fields, and records inside the sheet are cascaded and permanently removed.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Sheet tab ID (from add_sheet / get_sheet)"),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler((args) =>
      smartsheetApi.deleteSheet({ docid: args.docid, sheet_id: args.sheet_id }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_update_sheet",
    {
      description:
        "Update a WeCom smartsheet sub-sheet's properties. Per WeCom's endpoint description, only the `title` field is modifiable here — any other property (e.g. `index`) is NOT updatable through this endpoint. The inputSchema only declares title; extra keys in properties are stripped by zod on parse.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        properties: z
          .object({
            sheet_id: z.string().min(1).describe("Target sheet ID (required)"),
            title: z.string().optional().describe("New title (optional; only modifiable field)"),
          })
          .describe("Sheet properties — sheet_id required, title optional"),
      },
    },
    wrapToolHandler((args) =>
      smartsheetApi.updateSheet({
        docid: args.docid,
        properties: {
          sheet_id: args.properties.sheet_id,
          ...(args.properties.title !== undefined && { title: args.properties.title }),
        },
      }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_get_sheet",
    {
      description:
        "List sub-sheets of a WeCom smartsheet (doc_type=10). Despite the singular endpoint name, the API returns an ARRAY. By default only `type=smartsheet` items are returned; set need_all_type_sheet=true to include dashboards (type=dashboard) and external pages (type=external). Response shape differs from add_sheet: sheet_list items have is_visible + type but NO index.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z
          .string()
          .optional()
          .describe("Optional sheet_id filter; omit to list all sheets"),
        need_all_type_sheet: z
          .boolean()
          .optional()
          .describe(
            "When true, include dashboards and external pages; default false (smartsheet only)",
          ),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) =>
      smartsheetApi.getSheet({
        docid: args.docid,
        ...(args.sheet_id !== undefined && { sheet_id: args.sheet_id }),
        ...(args.need_all_type_sheet !== undefined && {
          need_all_type_sheet: args.need_all_type_sheet,
        }),
      }),
    ),
  );

  // ── View operations (T-E.16..19) ──────────────────────────────────────
  server.registerTool(
    "doc_smartsheet_add_view",
    {
      description:
        "Add a new view to a WeCom smartsheet sub-sheet. ViewType values: VIEW_TYPE_GRID / VIEW_TYPE_KANBAN / VIEW_TYPE_GALLERY / VIEW_TYPE_GANTT / VIEW_TYPE_CALENDAR. Conditional property rules (handler-enforced): GANTT requires property_gantt (and forbids property_calendar); CALENDAR requires property_calendar (and forbids property_gantt); Grid/Kanban/Gallery forbid BOTH. Gantt/Calendar start_date_field_id and end_date_field_id MUST point to FIELD_TYPE_DATE_TIME fields — preflight via doc_smartsheet_get_fields. Server-side limit: 200 views per sheet.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        view_title: z.string().min(1).describe("New view's title"),
        view_type: ViewTypeSchema.describe("View kind — see description for 5 supported values"),
        property_gantt: DateRangeViewPropertySchema.optional().describe(
          "Required when view_type=VIEW_TYPE_GANTT; forbidden otherwise",
        ),
        property_calendar: DateRangeViewPropertySchema.optional().describe(
          "Required when view_type=VIEW_TYPE_CALENDAR; forbidden otherwise",
        ),
      },
    },
    wrapToolHandler(async (args) => {
      const hasGantt = args.property_gantt !== undefined;
      const hasCal = args.property_calendar !== undefined;
      if (args.view_type === "VIEW_TYPE_GANTT") {
        if (!hasGantt) throw new Error("property_gantt is required when view_type=VIEW_TYPE_GANTT");
        if (hasCal)
          throw new Error("property_calendar must be omitted when view_type=VIEW_TYPE_GANTT");
      } else if (args.view_type === "VIEW_TYPE_CALENDAR") {
        if (!hasCal)
          throw new Error("property_calendar is required when view_type=VIEW_TYPE_CALENDAR");
        if (hasGantt)
          throw new Error("property_gantt must be omitted when view_type=VIEW_TYPE_CALENDAR");
      } else {
        if (hasGantt || hasCal)
          throw new Error(
            `property_gantt and property_calendar must both be omitted when view_type=${args.view_type}`,
          );
      }
      return smartsheetApi.addView({
        docid: args.docid,
        sheet_id: args.sheet_id,
        view_title: args.view_title,
        view_type: args.view_type,
        ...(hasGantt && { property_gantt: args.property_gantt }),
        ...(hasCal && { property_calendar: args.property_calendar }),
      });
    }),
  );

  server.registerTool(
    "doc_smartsheet_delete_views",
    {
      description:
        "Delete one or more views from a WeCom smartsheet sub-sheet. Plural endpoint (delete_views) — always a batch. IRREVERSIBLE: view configs (sort/filter/group/color) are permanently removed. The underlying data (records/fields) is NOT affected.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        view_ids: z
          .array(z.string().min(1))
          .min(1)
          .describe("One or more view IDs to delete (min 1)"),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler((args) =>
      smartsheetApi.deleteViews({
        docid: args.docid,
        sheet_id: args.sheet_id,
        view_ids: args.view_ids,
      }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_update_view",
    {
      description:
        "Update a WeCom smartsheet view — PATCH semantics. Both view_title and property are optional but AT LEAST ONE must be provided. Omitting a top-level property field (sort_spec/filter_spec/group_spec/color_spec) leaves it unchanged; explicit empty to clear (WeCom behavior on empties not fully documented — verify empirically). ViewColorCondition update vs create: include id to update existing, omit to create new.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        view_id: z.string().min(1).describe("View ID to update"),
        view_title: z.string().optional().describe("New title (optional)"),
        property: z
          .record(z.unknown())
          .optional()
          .describe(
            "Partial ViewProperty (sort_spec/filter_spec/group_spec/color_spec/hidden_fields etc.); passthrough shape",
          ),
      },
    },
    wrapToolHandler(async (args) => {
      if (args.view_title === undefined && args.property === undefined) {
        throw new Error(
          "at least one of view_title or property must be provided (PATCH semantics)",
        );
      }
      return smartsheetApi.updateView({
        docid: args.docid,
        sheet_id: args.sheet_id,
        view_id: args.view_id,
        ...(args.view_title !== undefined && { view_title: args.view_title }),
        ...(args.property !== undefined && { property: args.property }),
      });
    }),
  );

  server.registerTool(
    "doc_smartsheet_get_views",
    {
      description:
        "List views in a WeCom smartsheet sub-sheet. Offset-paginated — repeat with offset=response.next until has_more=false. Optional view_ids filter to fetch specific views only. Response items are full SmartSheetView objects including property subtree (sort/filter/group/color etc.).",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        view_ids: z
          .array(z.string().min(1))
          .optional()
          .describe("Optional filter: restrict response to these view IDs"),
        offset: z.number().int().nonnegative().optional().describe("Pagination offset; default 0"),
        limit: z
          .number()
          .int()
          .min(0)
          .max(1000)
          .optional()
          .describe(
            "Page size 0..1000. When 0/omitted WeCom returns min(total, 1000).",
          ),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) =>
      smartsheetApi.getViews({
        docid: args.docid,
        sheet_id: args.sheet_id,
        ...(args.view_ids !== undefined && { view_ids: args.view_ids }),
        ...(args.offset !== undefined && { offset: args.offset }),
        ...(args.limit !== undefined && { limit: args.limit }),
      }),
    ),
  );

  // ── Field operations (T-E.20..23) ─────────────────────────────────────
  server.registerTool(
    "doc_smartsheet_add_fields",
    {
      description:
        "Add one or more field columns to a WeCom smartsheet sub-sheet. Each AddField requires field_title + field_type. Optional property_* subtree (at most one, matching field_type per spec §4.4 mapping table): e.g. FIELD_TYPE_NUMBER -> property_number, FIELD_TYPE_DATE_TIME -> property_date_time, FIELD_TYPE_SELECT/SINGLE_SELECT -> property_select/single_select with options array. FIELD_TYPE_FORMULA is READ-ONLY and rejected. Server-side cap: 150 fields per sheet (request + existing).",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        fields: z
          .array(AddFieldSchema)
          .min(1)
          .describe(
            "AddField[] — each has field_title + field_type (+ optional property_*). FIELD_TYPE_FORMULA excluded (read-only).",
          ),
      },
    },
    wrapToolHandler((args) =>
      smartsheetApi.addFields({
        docid: args.docid,
        sheet_id: args.sheet_id,
        fields: args.fields,
      }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_delete_fields",
    {
      description:
        "Delete one or more field columns from a WeCom smartsheet sub-sheet. IRREVERSIBLE — cascades: all cell data for each deleted field across every record is permanently removed.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        field_ids: z
          .array(z.string().min(1))
          .min(1)
          .describe("One or more field IDs to delete (min 1)"),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler((args) =>
      smartsheetApi.deleteFields({
        docid: args.docid,
        sheet_id: args.sheet_id,
        field_ids: args.field_ids,
      }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_update_fields",
    {
      description:
        "Batch update WeCom smartsheet field columns — titles and/or property configurations. field_type is IMMUTABLE: must match the field's existing type (for a type change: delete + add). Each UpdateField MUST provide at least one of field_title or property_* (handler-enforced). field_title rename cannot equal the prior value (server rejects). FIELD_TYPE_FORMULA is read-only and rejected.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        fields: z
          .array(UpdateFieldSchema)
          .min(1)
          .describe(
            "UpdateField[] — each requires field_id + field_type (must match existing); at least one of field_title or property_* per entry (handler-enforced)",
          ),
      },
    },
    wrapToolHandler(async (args) => {
      for (let i = 0; i < args.fields.length; i++) {
        if (!hasAnyFieldMutation(args.fields[i] as Record<string, unknown>)) {
          throw new Error(
            `fields[${i}] must provide at least one of field_title or property_* (got only field_id + field_type)`,
          );
        }
      }
      return smartsheetApi.updateFields({
        docid: args.docid,
        sheet_id: args.sheet_id,
        fields: args.fields,
      });
    }),
  );

  server.registerTool(
    "doc_smartsheet_get_fields",
    {
      description:
        "Retrieve fields for a WeCom smartsheet sub-sheet. Optional filters: view_id (fields visible in a specific view), field_ids (restrict by IDs), field_titles (restrict by titles). Offset-paginated but WITHOUT has_more/next — compute next page as `offset + fields.length < total` (distinct from get_views). Response fields[] items may include per-type property_* subtree (full configuration, unlike add/update responses which only echo basics).",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        view_id: z
          .string()
          .optional()
          .describe("Optional: restrict to fields visible in this view"),
        field_ids: z
          .array(z.string().min(1))
          .optional()
          .describe("Optional: filter by field IDs"),
        field_titles: z
          .array(z.string().min(1))
          .optional()
          .describe("Optional: filter by field titles"),
        offset: z.number().int().nonnegative().optional().describe("Pagination offset; default 0"),
        limit: z
          .number()
          .int()
          .min(0)
          .max(1000)
          .optional()
          .describe(
            "Page size 0..1000. When 0/omitted WeCom returns min(total, 1000).",
          ),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) =>
      smartsheetApi.getFields({
        docid: args.docid,
        sheet_id: args.sheet_id,
        ...(args.view_id !== undefined && { view_id: args.view_id }),
        ...(args.field_ids !== undefined && { field_ids: args.field_ids }),
        ...(args.field_titles !== undefined && { field_titles: args.field_titles }),
        ...(args.offset !== undefined && { offset: args.offset }),
        ...(args.limit !== undefined && { limit: args.limit }),
      }),
    ),
  );

  // ── Record operations (T-E.24..27) ────────────────────────────────────
  server.registerTool(
    "doc_smartsheet_add_records",
    {
      description:
        "Add one or more records (rows) to a WeCom smartsheet sub-sheet. PREFLIGHT REQUIRED: call doc_smartsheet_get_fields first to resolve each field's field_type so you can construct correctly-shaped CellValue per the spec §4.4 cell-value-variant table. key_type (default CELL_VALUE_KEY_TYPE_FIELD_TITLE) applies to BOTH the values map keys AND the response format. FORBIDDEN value fields: CREATED_TIME / MODIFIED_TIME / CREATED_USER / MODIFIED_USER / FORMULA / REFERENCE / WWGROUP / AUTONUMBER (server computes or ignores). Server soft cap: 500 rows per call. Sheet-wide hard caps: 100k rows total, 15M cells total.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        key_type: CellValueKeyTypeSchema
          .optional()
          .describe(
            "Key basis for values map + response format; default CELL_VALUE_KEY_TYPE_FIELD_TITLE",
          ),
        records: z
          .array(AddRecordSchema)
          .min(1)
          .describe(
            "AddRecord[] — each has values keyed by field_title or field_id per key_type; construct CellValue per field_type (see get_fields)",
          ),
      },
    },
    wrapToolHandler((args) =>
      smartsheetApi.addRecords({
        docid: args.docid,
        sheet_id: args.sheet_id,
        ...(args.key_type !== undefined && { key_type: args.key_type }),
        records: args.records,
      }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_delete_records",
    {
      description:
        "Delete one or more records (rows) from a WeCom smartsheet sub-sheet. IRREVERSIBLE — all cell data in each deleted record is permanently removed. Server soft cap: 500 records per call.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        record_ids: z
          .array(z.string().min(1))
          .min(1)
          .describe("One or more record IDs to delete (min 1)"),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler((args) =>
      smartsheetApi.deleteRecords({
        docid: args.docid,
        sheet_id: args.sheet_id,
        record_ids: args.record_ids,
      }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_update_records",
    {
      description:
        "Update cell values in existing records of a WeCom smartsheet sub-sheet. Each UpdateRecord requires record_id + values map; ONLY fields in values are updated — omitted fields retain current value (partial update). PREFLIGHT: doc_smartsheet_get_records for record_ids + doc_smartsheet_get_fields for field_type -> CellValue construction. Forbidden value fields (same as add_records): CREATED_TIME / MODIFIED_TIME / CREATED_USER / MODIFIED_USER / FORMULA / REFERENCE / WWGROUP / AUTONUMBER. key_type (default CELL_VALUE_KEY_TYPE_FIELD_TITLE) applies to request+response. Server soft cap: 500 records per call.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        key_type: CellValueKeyTypeSchema
          .optional()
          .describe(
            "Key basis for values map + response format; default CELL_VALUE_KEY_TYPE_FIELD_TITLE",
          ),
        records: z
          .array(CommonRecordSchema)
          .min(1)
          .describe(
            "UpdateRecord[] — each must include record_id; values carries only the cells to change",
          ),
      },
    },
    wrapToolHandler((args) =>
      smartsheetApi.updateRecords({
        docid: args.docid,
        sheet_id: args.sheet_id,
        ...(args.key_type !== undefined && { key_type: args.key_type }),
        records: args.records,
      }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_get_records",
    {
      description:
        "Query records (rows) from a WeCom smartsheet sub-sheet. Optional filters: view_id (visibility scope), record_ids (specific rows), field_titles or field_ids (column-select — must match key_type), sort (multi-field), filter_spec (FilterSpec, reuses ViewProperty shape). Pagination: total/has_more/next + ver. CONSTRAINTS (handler-enforced): sort and filter_spec are mutually exclusive — for filter+sort combos, define a view with both and query via view_id. field_titles requires key_type=CELL_VALUE_KEY_TYPE_FIELD_TITLE (default); field_ids requires key_type=CELL_VALUE_KEY_TYPE_FIELD_ID. Response returns FullRecord[] with create_time/update_time/creator_user_id/modifier_user_id.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        view_id: z.string().optional().describe("Optional: visibility scope"),
        record_ids: z
          .array(z.string().min(1))
          .optional()
          .describe("Optional: fetch specific records by ID"),
        key_type: CellValueKeyTypeSchema
          .optional()
          .describe(
            "Key basis for response values + column select; default CELL_VALUE_KEY_TYPE_FIELD_TITLE",
          ),
        field_titles: z
          .array(z.string().min(1))
          .optional()
          .describe("Column-select — only when key_type=CELL_VALUE_KEY_TYPE_FIELD_TITLE"),
        field_ids: z
          .array(z.string().min(1))
          .optional()
          .describe("Column-select — only when key_type=CELL_VALUE_KEY_TYPE_FIELD_ID"),
        sort: z
          .array(z.record(z.unknown()))
          .optional()
          .describe("RecordSort[] — multi-field sort. MUTUALLY EXCLUSIVE with filter_spec."),
        offset: z.number().int().nonnegative().optional().describe("Pagination offset; default 0"),
        // limit=0 is a documented sentinel per spec §4.4 line 4776 meaning
        // "use server default (returns min(total, 1000))" — distinct from
        // omitting the field entirely. Both are accepted; spec lists the
        // valid range as 1..1000 + 0 sentinel.
        limit: z.number().int().min(0).max(1000).optional().describe(
          "Page size 0..1000; 0/omit = server default min(total, 1000)",
        ),
        ver: z.number().int().nonnegative().optional().describe("Optional version assertion"),
        filter_spec: z
          .record(z.unknown())
          .optional()
          .describe(
            "FilterSpec (reuses ViewProperty shape). MUTUALLY EXCLUSIVE with sort.",
          ),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler(async (args) => {
      // Cross-field validation deferred to handler instead of zod refinement.
      // Spec §4.4 line 4806-4807 prescribes `conditionalEnumRefinement` /
      // `xorRefinement`-style zod refinements, but MCP SDK's
      // `server.registerTool` accepts `ZodRawShape` (a Record<string, ZodType>)
      // — NOT a `ZodObject` — so top-level `.superRefine` cannot be attached
      // at registration time. This is the established project pattern:
      // doc_rename / doc_create / doc_smartsheet_add_view /
      // doc_smartsheet_update_view / doc_smartsheet_update_fields all
      // enforce cross-field constraints in the handler with the same
      // rationale. Errors flow through wrapToolHandler -> formatMcpError
      // and surface to the caller as plain text MCP errors.
      //
      // Sort vs filter_spec mutex (spec §4.4 line 4791).
      if (args.sort !== undefined && args.filter_spec !== undefined) {
        throw new Error(
          "sort and filter_spec are mutually exclusive (use a view with both for combined filter+sort)",
        );
      }
      // Column-select must match key_type (spec §4.4 line 4796-4799).
      const isIdMode = args.key_type === "CELL_VALUE_KEY_TYPE_FIELD_ID";
      if (args.field_titles !== undefined && isIdMode) {
        throw new Error(
          "field_titles requires key_type=CELL_VALUE_KEY_TYPE_FIELD_TITLE (default); use field_ids when key_type=CELL_VALUE_KEY_TYPE_FIELD_ID",
        );
      }
      if (args.field_ids !== undefined && !isIdMode) {
        throw new Error(
          "field_ids requires key_type=CELL_VALUE_KEY_TYPE_FIELD_ID; use field_titles when key_type=CELL_VALUE_KEY_TYPE_FIELD_TITLE (default)",
        );
      }
      return smartsheetApi.getRecords({
        docid: args.docid,
        sheet_id: args.sheet_id,
        ...(args.view_id !== undefined && { view_id: args.view_id }),
        ...(args.record_ids !== undefined && { record_ids: args.record_ids }),
        ...(args.key_type !== undefined && { key_type: args.key_type }),
        ...(args.field_titles !== undefined && { field_titles: args.field_titles }),
        ...(args.field_ids !== undefined && { field_ids: args.field_ids }),
        ...(args.sort !== undefined && { sort: args.sort }),
        ...(args.offset !== undefined && { offset: args.offset }),
        ...(args.limit !== undefined && { limit: args.limit }),
        ...(args.ver !== undefined && { ver: args.ver }),
        ...(args.filter_spec !== undefined && { filter_spec: args.filter_spec }),
      });
    }),
  );

  // ── Field group operations (T-E.28..31) ───────────────────────────────
  server.registerTool(
    "doc_smartsheet_add_field_group",
    {
      description:
        "Create a WeCom smartsheet field group (named field collection within a sub-sheet). name MUST be unique within the sheet. Optional `children` pre-populates with member fields. Server-side caps: <=150 groups per sheet; <=150 fields per group. Exclusive membership: each field belongs to AT MOST one group — a field already in another group must be removed there first (preflight via doc_smartsheet_get_field_groups).",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        name: z.string().min(1).describe("Group name (must be unique within sheet)"),
        children: z
          .array(z.object({ field_id: z.string().min(1) }).strict())
          .optional()
          .describe("Optional initial members (each must NOT already be in another group)"),
      },
    },
    wrapToolHandler((args) =>
      smartsheetApi.addFieldGroup({
        docid: args.docid,
        sheet_id: args.sheet_id,
        name: args.name,
        ...(args.children !== undefined && { children: args.children }),
      }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_delete_field_groups",
    {
      description:
        "Delete one or more WeCom smartsheet field groups (plural endpoint). MEMBER FIELDS ARE NOT DELETED — they survive as ungrouped fields with all data preserved. To delete the fields themselves, use doc_smartsheet_delete_fields.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        field_group_ids: z
          .array(z.string().min(1))
          .min(1)
          .describe("One or more field group IDs to delete (min 1)"),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler((args) =>
      smartsheetApi.deleteFieldGroups({
        docid: args.docid,
        sheet_id: args.sheet_id,
        field_group_ids: args.field_group_ids,
      }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_update_field_group",
    {
      description:
        "Update a single WeCom smartsheet field group's name and/or member list. Singular endpoint (cf. plural delete_field_groups). PATCH semantics: at least one of name/children must be provided (handler-enforced); omitting children leaves current members untouched. CHILDREN IS FULL REPLACEMENT (not delta) — fields not in the new list leave the group. Same constraints as add_field_group: name unique within sheet, <=150 fields per group, exclusive membership.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        field_group_id: z.string().min(1).describe("Group to update"),
        name: z.string().min(1).optional().describe("New group name (must be unique within sheet)"),
        children: z
          .array(z.object({ field_id: z.string().min(1) }).strict())
          .optional()
          .describe(
            "FULL REPLACEMENT member list (not delta). Omitting leaves current members untouched.",
          ),
      },
    },
    wrapToolHandler(async (args) => {
      if (args.name === undefined && args.children === undefined) {
        throw new Error("at least one of name or children must be provided (PATCH semantics)");
      }
      return smartsheetApi.updateFieldGroup({
        docid: args.docid,
        sheet_id: args.sheet_id,
        field_group_id: args.field_group_id,
        ...(args.name !== undefined && { name: args.name }),
        ...(args.children !== undefined && { children: args.children }),
      });
    }),
  );

  server.registerTool(
    "doc_smartsheet_get_field_groups",
    {
      description:
        "List field groups in a WeCom smartsheet sub-sheet. Paginated (total/has_more/next). No filter options. Returns full FieldGroup[] including children member fields.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        sheet_id: z.string().min(1).describe("Target sheet ID"),
        offset: z.number().int().nonnegative().optional().describe("Pagination offset; default 0"),
        limit: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Page size (positive int; upper bound not documented by WeCom)"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) =>
      smartsheetApi.getFieldGroups({
        docid: args.docid,
        sheet_id: args.sheet_id,
        ...(args.offset !== undefined && { offset: args.offset }),
        ...(args.limit !== undefined && { limit: args.limit }),
      }),
    ),
  );

  // ── Content permission operations (T-E.32..36) ────────────────────────
  server.registerTool(
    "doc_smartsheet_get_content_priv",
    {
      description:
        "Query content-permission rules on a WeCom smartsheet. type=1 fetches the unique all-member rule (omit rule_id_list); type=2 fetches specific extra rules — pass rule_id_list with the rule IDs to retrieve. Response returns rule_list[] with full ContentRule shapes including priv_list (sheet/field/record-level permission subtrees, passed through opaque per spec).",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        type: ContentRuleTypeSchema.describe(
          "1 = all-member rule (unique); 2 = extra rules (use with rule_id_list)",
        ),
        rule_id_list: z
          .array(z.number().int().nonnegative())
          .optional()
          .describe("Required (in practice) when type=2 — list of extra rule IDs"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) =>
      smartsheetApi.contentPrivGet({
        docid: args.docid,
        type: args.type,
        ...(args.rule_id_list !== undefined && { rule_id_list: args.rule_id_list }),
      }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_update_content_priv",
    {
      description:
        "Set per-sheet privilege configuration on a WeCom smartsheet content-permission rule. type=1 targets the all-member rule (rule_id MUST be omitted); type=2 targets an extra rule (rule_id REQUIRED). name optional rename for type=2 only. priv_list[] carries SheetContentPriv subtrees (passthrough at MCP layer; nested shape rules: type=1 requires field_priv.field_default_rule, type=2 forbids it; record_priv required when priv=2/3 — WeCom validates server-side). Use priv_list[].clear=true to reset a sheet's rule to defaults. Record-condition field_id can be the literal 'CREATED_USER' for record-creator match. To modify roster of a type=2 rule, use doc_smartsheet_update_content_priv_rule_members instead.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        type: ContentRuleTypeSchema.describe(
          "1 = all-member rule (rule_id forbidden); 2 = extra rule (rule_id required)",
        ),
        rule_id: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe("Required when type=2; forbidden when type=1"),
        name: z
          .string()
          .min(1)
          .optional()
          .describe("Rename an extra rule (type=2 only); ignored when type=1"),
        priv_list: z
          .array(z.record(z.unknown()))
          .optional()
          .describe(
            "SheetContentPriv[] — per-sheet privilege configs; passthrough (server validates type-vs-shape rules)",
          ),
      },
    },
    wrapToolHandler(async (args) => {
      if (args.type === 2 && args.rule_id === undefined) {
        throw new Error("rule_id is required when type=2 (extra rule)");
      }
      if (args.type === 1 && args.rule_id !== undefined) {
        throw new Error("rule_id must be omitted when type=1 (all-member rule)");
      }
      return smartsheetApi.contentPrivUpdate({
        docid: args.docid,
        type: args.type,
        ...(args.rule_id !== undefined && { rule_id: args.rule_id }),
        ...(args.name !== undefined && { name: args.name }),
        ...(args.priv_list !== undefined && { priv_list: args.priv_list }),
      });
    }),
  );

  server.registerTool(
    "doc_smartsheet_create_content_priv_rule",
    {
      description:
        "Create a new EMPTY extra-permission rule on a WeCom smartsheet. Returns the assigned rule_id — persist it for downstream content_priv_update (configure permissions) and content_priv_update_rule_members (assign members) calls. name MUST be unique within the smartsheet. Server-wide cap: <=20 extra rules per smartsheet. Typical workflow: create_rule -> content_priv_update(type=2, rule_id, priv_list) -> content_priv_update_rule_members(add_member_range).",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        name: z.string().min(1).describe("Rule display name (must be unique within smartsheet)"),
      },
    },
    wrapToolHandler((args) =>
      smartsheetApi.contentPrivCreateRule({
        docid: args.docid,
        name: args.name,
      }),
    ),
  );

  server.registerTool(
    "doc_smartsheet_update_content_priv_rule_members",
    {
      description:
        "Add and/or remove members on a WeCom smartsheet extra-permission rule. Batch-capable in both directions. PER-RULE CAP: <=50 members (sum of pre-existing + added - removed must stay within cap; preflight via content_priv_get to count). At least one of add_member_range/del_member_range must be provided (handler-enforced). No annotation (write).",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        rule_id: z.number().int().nonnegative().describe("Target extra rule ID"),
        add_member_range: z
          .object({ userid_list: z.array(z.string().min(1)).optional() })
          .strict()
          .optional()
          .describe("Members to add (userid_list)"),
        del_member_range: z
          .object({ userid_list: z.array(z.string().min(1)).optional() })
          .strict()
          .optional()
          .describe("Members to remove (userid_list)"),
      },
    },
    wrapToolHandler(async (args) => {
      if (args.add_member_range === undefined && args.del_member_range === undefined) {
        throw new Error(
          "at least one of add_member_range or del_member_range must be provided",
        );
      }
      return smartsheetApi.contentPrivUpdateRuleMembers({
        docid: args.docid,
        rule_id: args.rule_id,
        ...(args.add_member_range !== undefined && { add_member_range: args.add_member_range }),
        ...(args.del_member_range !== undefined && { del_member_range: args.del_member_range }),
      });
    }),
  );

  server.registerTool(
    "doc_smartsheet_delete_content_priv_rule",
    {
      description:
        "Delete one or more EXTRA-permission rules (type=2) from a WeCom smartsheet in batch. CANNOT delete the all-member rule (type=1). IRREVERSIBLE — rule definitions and member rosters are permanently removed; per-sheet privileges that depended on these rules revert.",
      inputSchema: {
        docid: z.string().min(1).describe("Smartsheet ID (doc_type=10)"),
        rule_id_list: z
          .array(z.number().int().nonnegative())
          .min(1)
          .describe("Extra rule IDs to delete (min 1; only type=2 rules)"),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler((args) =>
      smartsheetApi.contentPrivDeleteRule({
        docid: args.docid,
        rule_id_list: args.rule_id_list,
      }),
    ),
  );
}
