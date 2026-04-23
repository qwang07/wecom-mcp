/**
 * Doc module MCP Resources (T-H.2 forms, T-H.3 documents).
 *
 * Two list resources backed by local caches. Detail resources are NOT
 * registered — existing tools (doc_get_form_info, doc_get_info) serve that
 * role and write-through to the cache on the way.
 *
 *   wecom-doc://forms         → list of cached forms
 *   wecom-doc://documents     → list of cached docs
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DocumentCache, FormCache } from "./cache";

export function registerDocResources(
  server: McpServer,
  formCache: FormCache,
  documentCache: DocumentCache,
): void {
  server.registerResource(
    "doc-forms-list",
    "wecom-doc://forms",
    {
      description:
        "List of WeCom collection forms known to this MCP server. Populated by write-through from doc_create_form / doc_modify_form (oper=1) / doc_get_form_info; auto-evicted by doc_delete(formid). Each entry: {formid, form_title?, created_at?, last_fetched_at?, snapshot?}. WeCom has no list_forms API — this list reflects only forms the MCP has observed. Use doc_get_form_info(formid) to refresh the snapshot.",
      mimeType: "application/json",
    },
    async (uri) => {
      const entries = await formCache.list();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(entries, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    "doc-documents-list",
    "wecom-doc://documents",
    {
      description:
        "List of WeCom documents (doc/spreadsheet/smartsheet; doc_type 3/4/10) known to this MCP server. Populated by write-through from doc_create / doc_rename(docid) / doc_get_info; auto-evicted by doc_delete(docid). Each entry: {docid, doc_name?, doc_type?, created_at?, last_fetched_at?, snapshot?}. WeCom has no list_docs API — this list reflects only documents the MCP has observed. Use doc_get_info(docid) to refresh.",
      mimeType: "application/json",
    },
    async (uri) => {
      const entries = await documentCache.list();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(entries, null, 2),
          },
        ],
      };
    },
  );
}
