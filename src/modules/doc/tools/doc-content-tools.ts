import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import { DocEditRequestsFieldSchema } from "../../../schemas/doc";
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
}
