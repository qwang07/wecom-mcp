import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import {
  DocEditRequestsFieldSchema,
  DocEditSheetRequestsFieldSchema,
} from "../../../schemas/doc";
import type { ContentApi } from "../api/content";

export function registerDocContentTools(server: McpServer, contentApi: ContentApi): void {
  server.registerTool(
    "doc_get_content",
    {
      description:
        "Fetch the full content tree of a WeCom rich-text document (doc_type=3) plus its current `version` number. This is the REQUIRED PREFLIGHT for doc_edit_content: edit operations need accurate node indices and a version whose drift from the latest is <=100. Response passes through raw so unknown DocNodeType variants and node-property sub-trees flow unmodified. Indices are ephemeral — after any edit, call this again to refresh before the next batch.",
      inputSchema: {
        docid: z.string().min(1).describe("Document ID (rich-text doc, doc_type=3)"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) => contentApi.getContent({ docid: args.docid })),
  );

  server.registerTool(
    "doc_edit_content",
    {
      description:
        "Batch-apply up to 30 editing operations to a WeCom rich-text document (doc_type=3) atomically. ANY failure rolls back the ENTIRE batch — partial success is impossible. PREFLIGHT REQUIRED: call doc_get_content first to get current document tree + version (drift must be <=100). Operations process sequentially, so later operations' indices must account for shifts from earlier ones. Prefer descending-index ordering when targeting distinct regions; split into multiple batches for complex edits by re-fetching indices between batches. Supported UpdateRequest variants (exactly one per entry): replace_text / insert_text / delete_content / insert_image / insert_page_break / insert_table / insert_paragraph / update_text_property. Limits: ReplaceText/UpdateTextProperty ranges <=10; insert_table rows<=100, cols<=60, rows*cols<=1000; colors 6-char hex without '#'.",
      inputSchema: {
        docid: z.string().min(1).describe("Document ID (rich-text doc, doc_type=3)"),
        version: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe(
            "Expected document version (from doc_get_content). Drift from current must be <=100; omit to skip version checking.",
          ),
        requests: DocEditRequestsFieldSchema.describe(
          "Batch of 1..30 UpdateRequest oneof entries. Each entry has exactly ONE operation field.",
        ),
      },
    },
    wrapToolHandler((args) =>
      contentApi.editContent({
        docid: args.docid,
        ...(args.version !== undefined && { version: args.version }),
        requests: args.requests,
      }),
    ),
  );

  server.registerTool(
    "doc_get_sheet_properties",
    {
      description:
        "List the sheet tabs in a WeCom spreadsheet (doc_type=4) with each tab's sheet_id, title, row_count, and column_count. Typical preflight before doc_edit_sheet — resolves human-readable sheet names to sheet_id values used by all subsequent sheet operations.",
      inputSchema: {
        docid: z.string().min(1).describe("Spreadsheet ID (doc_type=4)"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) => contentApi.getSheetProperties({ docid: args.docid })),
  );

  server.registerTool(
    "doc_get_sheet_range_data",
    {
      description:
        "Read cell values + formatting from a range in a WeCom spreadsheet (doc_type=4). `range` uses A1 notation: single cells (A1) or rectangular ranges (A1:B5). Returns GridData with row-major rows[].values[] — each CellData has cell_value (currently oneof text|link) + optional cell_format.text_format (font/size/bold/italic/strikethrough/underline/color). Server-side range limits: rows<=1000, cols<=200, cells<=10000. Note: GridData.start_row/start_column are 0-based while A1 notation is 1-based.",
      inputSchema: {
        docid: z.string().min(1).describe("Spreadsheet ID (doc_type=4)"),
        sheet_id: z.string().min(1).describe("Sheet tab ID (from doc_get_sheet_properties)"),
        range: z
          .string()
          .min(1)
          .regex(/^[A-Z]+\d+(:[A-Z]+\d+)?$/, "must be A1 notation, e.g. A1 or A1:B5 (uppercase letters + digits)")
          .describe("A1 notation range, e.g. A1 / A1:B5 / C3:C10"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) =>
      contentApi.getSheetRangeData({
        docid: args.docid,
        sheet_id: args.sheet_id,
        range: args.range,
      }),
    ),
  );

  server.registerTool(
    "doc_edit_sheet",
    {
      description:
        "Batch-apply up to 5 editing operations to a WeCom spreadsheet (doc_type=4). Endpoint is spreadsheet/batch_update (NOT mod_sheet). CRITICAL: operations are NON-ATOMIC — on first failure, execution STOPS but already-applied operations are NOT rolled back. The response always includes `data.responses[]` (parallel to requests[], possibly truncated at the failed index) so the caller can identify what succeeded. On errcode !== 0, the tool returns `partial_success` with succeeded_count + failed_index + responses[] so the LLM can resubmit requests[N..] after fixing the failing op. Supported SheetUpdateRequest oneof variants (exactly one per entry): add_sheet_request / delete_sheet_request / update_range_request / delete_dimension_request. Limits: AddSheet column_count<=200 and row_count*column_count<=10000; UpdateRange grid_data rows<=1000, cols<=200, cells<=10000; DeleteDimension 1-based half-open [start_index, end_index) with end_index>start_index and dimension='ROW'|'COLUMN'. Critical idempotency rule: add_* operations are NOT idempotent — re-submitting creates duplicates, so failure recovery MUST skip already-succeeded operations.",
      inputSchema: {
        docid: z.string().min(1).describe("Spreadsheet ID (doc_type=4)"),
        requests: DocEditSheetRequestsFieldSchema.describe(
          "Batch of 1..5 SheetUpdateRequest oneof entries. Each entry has exactly ONE *_request field.",
        ),
      },
    },
    wrapToolHandler(async (args) => {
      const raw = await contentApi.editSheet({
        docid: args.docid,
        requests: args.requests,
      });
      if (raw.errcode !== 0) {
        // Partial-success envelope per spec §4.4 lines 3606-3640.
        // We do NOT throw WeComApiError here — that would surface as a plain
        // text MCP error and the LLM would lose the partial responses[]
        // needed to compute recovery. Instead return a structured object with
        // error:true + partial_success{succeeded_count, failed_index,
        // responses[]} so the LLM can resubmit requests[N..] after fixing
        // the failing op (add_* ops are NOT idempotent — the server-side
        // state for succeeded ops persists).
        //
        // failed_index semantics:
        // - When WeCom executed some ops before failing (responses.length=N>0),
        //   failed_index=N points at the op in requests[N] that actually
        //   failed.
        // - When WeCom rejected the batch pre-execution (responses
        //   missing/empty), failed_index=0 is returned as a convention;
        //   it may NOT correspond to a real "op[0] failed" — the LLM
        //   should check errcode/errmsg before retrying from requests[0].
        const responses = raw.data?.responses ?? [];
        return {
          error: true as const,
          errcode: raw.errcode,
          errmsg: raw.errmsg,
          partial_success: {
            succeeded_count: responses.length,
            failed_index: responses.length,
            responses,
          },
        };
      }
      return raw;
    }),
  );
}
