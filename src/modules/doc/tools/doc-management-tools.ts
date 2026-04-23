import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import { DocTypeSchema } from "../../../schemas/doc";
import type { DocumentApi } from "../api/document";
import type { DocumentCache, FormCache, DocType } from "../cache";

/**
 * Cache writes are best-effort (I2 pattern). If cache I/O fails AFTER a
 * successful WeCom API call, we log to stderr and continue so the LLM still
 * sees the success envelope and doesn't retry (which would create duplicates).
 */
async function safeCacheWrite(
  label: string,
  id: string,
  write: () => Promise<void>,
): Promise<void> {
  try {
    await write();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(
      `[doc-cache] WARN: ${label} failed for id=${id}: ${msg}. Cache may be stale; API call itself succeeded.`,
    );
  }
}

export function registerDocManagementTools(
  server: McpServer,
  documentApi: DocumentApi,
  documentCache: DocumentCache,
  formCache: FormCache,
): void {
  server.registerTool(
    "doc_create",
    {
      description:
        "Create a new WeCom document (doc_type=3), spreadsheet (4), or smartsheet (10). For collection forms use doc_create_form. Returns `docid` — the primary key required by ALL other Doc API calls; persist it immediately. `docid` is distinct from Drive's `fileid` for the same entity. Location rules: omit both spaceid and fatherid for default location; if one is provided the other must be too; otherwise the request is invalid. Write-through: the new docid is cached locally and becomes enumerable via wecom-doc://documents.",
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
      const res = await documentApi.createDoc({
        doc_type: args.doc_type,
        doc_name: args.doc_name,
        ...(args.spaceid !== undefined && { spaceid: args.spaceid }),
        ...(args.fatherid !== undefined && { fatherid: args.fatherid }),
        ...(args.admin_users !== undefined && { admin_users: args.admin_users }),
      });
      await safeCacheWrite("documentCache.recordCreate", res.docid, () =>
        documentCache.recordCreate({
          docid: res.docid,
          doc_name: args.doc_name,
          doc_type: args.doc_type as DocType,
        }),
      );
      return res;
    }),
  );

  server.registerTool(
    "doc_rename",
    {
      description:
        "Rename a WeCom document / spreadsheet / smartsheet (docid) OR a collection form (formid). Exactly ONE of docid or formid must be provided. Can only rename entities created by the calling app (self-built app's own creations); cross-app renames fail. ID taxonomy reminder: docid (wedoc APIs for doc/sheet/smartsheet) is distinct from formid (wedoc collection-form APIs) and from Drive's fileid. Write-through: the relevant local cache (wecom-doc://documents or wecom-doc://forms) gets the new name on success.",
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
      const res = await documentApi.renameDoc({
        new_name: args.new_name,
        ...(args.docid !== undefined && { docid: args.docid }),
        ...(args.formid !== undefined && { formid: args.formid }),
      });
      if (args.docid !== undefined) {
        await safeCacheWrite("documentCache.recordUpdate", args.docid, () =>
          documentCache.recordUpdate({
            docid: args.docid!,
            doc_name: args.new_name,
          }),
        );
      } else if (args.formid !== undefined) {
        await safeCacheWrite("formCache.recordUpdate", args.formid, () =>
          formCache.recordUpdate({
            formid: args.formid!,
            form_title: args.new_name,
          }),
        );
      }
      return res;
    }),
  );

  server.registerTool(
    "doc_delete",
    {
      description:
        "Delete a WeCom document / spreadsheet / smartsheet (docid) OR collection form (formid). Exactly ONE of docid or formid must be provided. Can only delete entities created by the calling app. IRREVERSIBLE — the entity and its content are removed permanently. Auto-evicts the corresponding local cache entry on success.",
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
      const res = await documentApi.deleteDoc({
        ...(args.docid !== undefined && { docid: args.docid }),
        ...(args.formid !== undefined && { formid: args.formid }),
      });
      // Auto-evict corresponding cache entry on successful delete.
      if (args.docid !== undefined) {
        await safeCacheWrite("documentCache.evict", args.docid, async () => {
          await documentCache.evict(args.docid!);
        });
      } else if (args.formid !== undefined) {
        await safeCacheWrite("formCache.evict", args.formid, async () => {
          await formCache.evict(args.formid!);
        });
      }
      return res;
    }),
  );

  server.registerTool(
    "doc_get_info",
    {
      description:
        "Get basic metadata (docid, doc_name, create_time, modify_time, doc_type) for a WeCom document / spreadsheet / smartsheet. Accepts ONLY docid — despite the WeCom doc description mentioning collection forms, formid is NOT supported here. For collection-form metadata use doc_get_form_info. Authorship (creator_userid) is NOT exposed at this endpoint. Write-through: the document metadata is cached under wecom-doc://documents for cross-session discovery.",
      inputSchema: {
        docid: z.string().min(1).describe("Document ID (docid, NOT formid)"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler(async (args) => {
      const res = await documentApi.getDocInfo({ docid: args.docid });
      // Response shape: { doc_base_info: {docid, doc_name, doc_type, ...} }
      const base = (res as { doc_base_info?: { doc_name?: string; doc_type?: DocType } })
        .doc_base_info;
      await safeCacheWrite("documentCache.recordFetch", args.docid, () =>
        documentCache.recordFetch({
          docid: args.docid,
          ...(base?.doc_name !== undefined && { doc_name: base.doc_name }),
          ...(base?.doc_type !== undefined && { doc_type: base.doc_type }),
          snapshot: res,
        }),
      );
      return res;
    }),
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

  server.registerTool(
    "doc_evict_document_cache",
    {
      description:
        "Remove a single document entry from the LOCAL MCP cache (wecom-doc://documents resource). Use only when the cache is out of sync — e.g. a document was deleted outside this MCP instance. LOCAL-ONLY: does NOT touch the WeCom server, does NOT call any WeCom endpoint. doc_delete(docid) already auto-evicts on success, so you only need this for cache-sync cases. Returns {existed: true} if a cached entry was removed, {existed: false} otherwise (idempotent).",
      inputSchema: {
        docid: z
          .string()
          .min(1)
          .describe("Document ID to remove from the local cache."),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler(async (args) => {
      const existed = await documentCache.evict(args.docid);
      return { existed };
    }),
  );
}
