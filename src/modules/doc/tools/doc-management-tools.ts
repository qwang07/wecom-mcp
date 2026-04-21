import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import { DocTypeSchema } from "../../../schemas/doc";
import type { DocumentApi } from "../api/document";

export function registerDocManagementTools(
  server: McpServer,
  documentApi: DocumentApi,
): void {
  server.registerTool(
    "doc_create",
    {
      description:
        "Create a new WeCom document (doc_type=3), spreadsheet (4), or smartsheet (10). For collection forms use doc_create_form. Returns `docid` — the primary key required by ALL other Doc API calls; persist it immediately. `docid` is distinct from Drive's `fileid` for the same entity. Location rules: omit both spaceid and fatherid for default location; if one is provided the other must be too; otherwise the request is invalid.",
      inputSchema: {
        doc_type: DocTypeSchema.describe(
          "Document kind: 3=文档, 4=表格 (spreadsheet), 10=智能表格 (smartsheet). Use doc_create_form for collection forms.",
        ),
        doc_name: z.string().min(1).describe("Document name (<=255 chars; server truncates excess)"),
        spaceid: z.string().optional().describe("Target Drive space ID. Must be paired with fatherid."),
        fatherid: z
          .string()
          .optional()
          .describe(
            "Parent folder fileid (use spaceid for root). Must be paired with spaceid.",
          ),
        admin_users: z
          .array(z.string())
          .optional()
          .describe("Userids granted admin role on the created document."),
      },
    },
    wrapToolHandler(async (args) => {
      const hasSpace = args.spaceid !== undefined;
      const hasFather = args.fatherid !== undefined;
      if (hasSpace !== hasFather) {
        throw new Error(
          `spaceid and fatherid must both be set or both omitted (got spaceid=${hasSpace}, fatherid=${hasFather})`,
        );
      }
      return documentApi.createDoc({
        doc_type: args.doc_type,
        doc_name: args.doc_name,
        ...(args.spaceid !== undefined && { spaceid: args.spaceid }),
        ...(args.fatherid !== undefined && { fatherid: args.fatherid }),
        ...(args.admin_users !== undefined && { admin_users: args.admin_users }),
      });
    }),
  );
}
