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

  server.registerTool(
    "doc_rename",
    {
      description:
        "Rename a WeCom document / spreadsheet / smartsheet (docid) OR a collection form (formid). Exactly ONE of docid or formid must be provided. Can only rename entities created by the calling app (self-built app's own creations); cross-app renames fail. ID taxonomy reminder: docid (wedoc APIs for doc/sheet/smartsheet) is distinct from formid (wedoc collection-form APIs) and from Drive's fileid.",
      inputSchema: {
        docid: z
          .string()
          .optional()
          .describe(
            "Document/spreadsheet/smartsheet ID (doc_type 3/4/10). XOR with formid.",
          ),
        formid: z
          .string()
          .optional()
          .describe("Collection form ID. XOR with docid."),
        new_name: z
          .string()
          .min(1)
          .describe("New name (<=255 chars; server truncates excess)"),
      },
    },
    wrapToolHandler(async (args) => {
      const hasDoc = args.docid !== undefined;
      const hasForm = args.formid !== undefined;
      if (hasDoc === hasForm) {
        throw new Error(
          `Exactly one of docid or formid must be provided (got docid=${hasDoc}, formid=${hasForm})`,
        );
      }
      return documentApi.renameDoc({
        new_name: args.new_name,
        ...(args.docid !== undefined && { docid: args.docid }),
        ...(args.formid !== undefined && { formid: args.formid }),
      });
    }),
  );

  server.registerTool(
    "doc_delete",
    {
      description:
        "Delete a WeCom document / spreadsheet / smartsheet (docid) OR collection form (formid). Exactly ONE of docid or formid must be provided. Can only delete entities created by the calling app. IRREVERSIBLE — the entity and its content are removed permanently.",
      inputSchema: {
        docid: z
          .string()
          .optional()
          .describe("Document/spreadsheet/smartsheet ID. XOR with formid."),
        formid: z.string().optional().describe("Collection form ID. XOR with docid."),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler(async (args) => {
      const hasDoc = args.docid !== undefined;
      const hasForm = args.formid !== undefined;
      if (hasDoc === hasForm) {
        throw new Error(
          `Exactly one of docid or formid must be provided (got docid=${hasDoc}, formid=${hasForm})`,
        );
      }
      return documentApi.deleteDoc({
        ...(args.docid !== undefined && { docid: args.docid }),
        ...(args.formid !== undefined && { formid: args.formid }),
      });
    }),
  );

  server.registerTool(
    "doc_get_info",
    {
      description:
        "Get basic metadata (docid, doc_name, create_time, modify_time, doc_type) for a WeCom document / spreadsheet / smartsheet. Accepts ONLY docid — despite the WeCom doc description mentioning collection forms, formid is NOT supported here. For collection-form metadata use doc_get_form_info. Authorship (creator_userid) is NOT exposed at this endpoint.",
      inputSchema: {
        docid: z.string().min(1).describe("Document ID (docid, NOT formid)"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) => documentApi.getDocInfo({ docid: args.docid })),
  );

  server.registerTool(
    "doc_share",
    {
      description:
        "Get a shareable URL for a WeCom document / spreadsheet / smartsheet (docid) OR collection form (formid). Exactly ONE of docid or formid must be provided. Only accessible for entities created by the calling app. Response field is `share_url` (singular — matches drive_share_file; contrasts drive_share_space which uses `space_share_url`).",
      inputSchema: {
        docid: z
          .string()
          .optional()
          .describe("Document/spreadsheet/smartsheet ID. XOR with formid."),
        formid: z.string().optional().describe("Collection form ID. XOR with docid."),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler(async (args) => {
      const hasDoc = args.docid !== undefined;
      const hasForm = args.formid !== undefined;
      if (hasDoc === hasForm) {
        throw new Error(
          `Exactly one of docid or formid must be provided (got docid=${hasDoc}, formid=${hasForm})`,
        );
      }
      return documentApi.shareDoc({
        ...(args.docid !== undefined && { docid: args.docid }),
        ...(args.formid !== undefined && { formid: args.formid }),
      });
    }),
  );
}
