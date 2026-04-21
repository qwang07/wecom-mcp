import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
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
}
