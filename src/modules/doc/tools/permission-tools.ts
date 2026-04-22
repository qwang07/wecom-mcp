import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import type { DocPermissionApi } from "../api/permission";
import type { DocSetJoinRuleRequest } from "../api/types";

const DocCorpAuth = z.union([z.literal(1), z.literal(2)]);

const DeptAuthEntry = z.object({
  type: z.literal(2),
  departmentid: z.number().int().nonnegative(),
  auth: DocCorpAuth,
});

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

  server.registerTool(
    "doc_set_join_rule",
    {
      description:
        "Update a WeCom document's access rule (corp-internal/external visibility, admin-approval gates, external-share ban) and optionally replace its department ACL (co_auth_list). PATCH semantics: every access_rule field is optional — omitted = unchanged, provided = overwritten. Department ACL is gated behind `update_co_auth_list`: omitted or false leaves the ACL untouched; true with a non-empty co_auth_list REPLACES the full list; true with [] CLEARS it entirely. COUPLING CONSTRAINTS (enforced client-side before API call): (1) enable_corp_internal=false REQUIRES corp_internal_approve_only_by_admin=true; (2) enable_corp_external=false AND ban_share_external=false REQUIRES corp_external_approve_only_by_admin=true. ADMIN PRECONDITION (server-enforced): before setting corp_*_approve_only_by_admin=true, the document must already have at least one admin (auth=7) — preflight via doc_get_permission or grant admin via doc_set_member first. Only operates on documents created by the calling app.",
      inputSchema: {
        docid: z.string().min(1).describe("Document ID (doc/sheet/smartsheet)"),
        enable_corp_internal: z
          .boolean()
          .optional()
          .describe("Allow internal (corp) members"),
        corp_internal_auth: DocCorpAuth.optional().describe(
          "Default auth for internal: 1=readonly, 2=read-write",
        ),
        enable_corp_external: z
          .boolean()
          .optional()
          .describe("Allow external users"),
        corp_external_auth: DocCorpAuth.optional().describe(
          "Default auth for external: 1=readonly, 2=read-write",
        ),
        corp_internal_approve_only_by_admin: z
          .boolean()
          .optional()
          .describe("Internal access requires admin approval"),
        corp_external_approve_only_by_admin: z
          .boolean()
          .optional()
          .describe("External access requires admin approval"),
        ban_share_external: z
          .boolean()
          .optional()
          .describe("Prohibit sharing to external users"),
        update_co_auth_list: z
          .boolean()
          .optional()
          .describe(
            "Gate for applying co_auth_list: true = replace (empty [] clears); false/omitted = ACL untouched",
          ),
        co_auth_list: z
          .array(DeptAuthEntry)
          .optional()
          .describe(
            "Full replacement list (applied only when update_co_auth_list=true). Each entry: {type:2, departmentid, auth:1|2}",
          ),
      },
    },
    wrapToolHandler((args) => {
      // C1 — coupling: enable_corp_internal=false requires approve_only_by_admin=true
      if (
        args.enable_corp_internal === false &&
        args.corp_internal_approve_only_by_admin !== true
      ) {
        throw new Error(
          "enable_corp_internal=false requires corp_internal_approve_only_by_admin=true (spec §4.4 doc_set_join_rule)",
        );
      }
      // C1 — coupling: enable_corp_external=false && ban_share_external=false
      //                requires corp_external_approve_only_by_admin=true
      if (
        args.enable_corp_external === false &&
        args.ban_share_external === false &&
        args.corp_external_approve_only_by_admin !== true
      ) {
        throw new Error(
          "enable_corp_external=false AND ban_share_external=false requires corp_external_approve_only_by_admin=true (spec §4.4 doc_set_join_rule)",
        );
      }
      const body: DocSetJoinRuleRequest = {
        docid: args.docid,
        ...(args.enable_corp_internal !== undefined && {
          enable_corp_internal: args.enable_corp_internal,
        }),
        ...(args.corp_internal_auth !== undefined && {
          corp_internal_auth: args.corp_internal_auth,
        }),
        ...(args.enable_corp_external !== undefined && {
          enable_corp_external: args.enable_corp_external,
        }),
        ...(args.corp_external_auth !== undefined && {
          corp_external_auth: args.corp_external_auth,
        }),
        ...(args.corp_internal_approve_only_by_admin !== undefined && {
          corp_internal_approve_only_by_admin:
            args.corp_internal_approve_only_by_admin,
        }),
        ...(args.corp_external_approve_only_by_admin !== undefined && {
          corp_external_approve_only_by_admin:
            args.corp_external_approve_only_by_admin,
        }),
        ...(args.ban_share_external !== undefined && {
          ban_share_external: args.ban_share_external,
        }),
        ...(args.update_co_auth_list !== undefined && {
          update_co_auth_list: args.update_co_auth_list,
        }),
        ...(args.co_auth_list !== undefined && {
          co_auth_list: args.co_auth_list,
        }),
      };
      return permissionApi.setJoinRule(body);
    }),
  );

  // T-E.44..45: doc_set_member / doc_set_security.
}
