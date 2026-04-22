import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import type { DocPermissionApi } from "../api/permission";

export function registerDocPermissionTools(
  server: McpServer,
  permissionApi: DocPermissionApi,
): void {
  server.registerTool(
    "doc_get_permission",
    {
      description:
        "Get a WeCom document's full permission configuration: access_rule, secure_setting (incl. nested watermark), doc_member_list (users incl. tmp_external_userid branch), and co_auth_list (department ACL). DOCID ONLY — does NOT accept formid (forms have no permission surface via this endpoint). Only works for documents created by the calling app (cross-app reads return error). DOC-SIDE shape DISTINCT from Drive's drive_file_permission: corp_internal_auth ∈ {1,2} (vs Drive {1,4,255}); watermark nested inside secure_setting (vs top-level in Drive); member list uses doc_member_list key (vs Drive file_member_list); member list supports tmp_external_userid (Drive does NOT); department ACL is separate co_auth_list (vs inlined in Drive); no inherit_father_auth (docs lack inheritance). Response includes enable_readonly_comment which is VISIBLE here but NOT writable via doc_set_security (admin-UI only).",
      inputSchema: {
        docid: z
          .string()
          .min(1)
          .describe("Document ID (doc/sheet/smartsheet — NOT formid)"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) => permissionApi.getPermission({ docid: args.docid })),
  );

  // T-E.43..45: doc_set_join_rule / doc_set_member / doc_set_security.
}
