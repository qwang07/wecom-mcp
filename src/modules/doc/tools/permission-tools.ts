import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import { DocAuthSchema, DocCorpAuthSchema } from "../../../schemas/auth";
import { BATCH_LIMITS } from "../../../util/batch";
import { xorRefinement } from "../../../util/validators";
import type { DocPermissionApi } from "../api/permission";
import type {
  DocSetJoinRuleRequest,
  DocSetMemberRequest,
  DocSetSecurityRequest,
} from "../api/types";

// Watermark sub-fields independently patchable (Partial<DocWatermark>).
// margin_type ∈ {1,2} per spec §4.4 line 5798 (1=sparse, 2=dense).
const WatermarkPatch = z
  .object({
    margin_type: z.union([z.literal(1), z.literal(2)]),
    show_visitor_name: z.boolean(),
    show_text: z.boolean(),
    text: z.string(),
  })
  .partial();

// DocAuth {1,2,7} and DocCorpAuth {1,2} imported from src/schemas/auth.ts —
// single source of truth for Doc-side auth enums (used by T-E.42..45).

const DeptAuthEntry = z.object({
  type: z.literal(2),
  departmentid: z.number().int().nonnegative(),
  auth: DocCorpAuthSchema,
});

// Upsert entry — type:1 (member), XOR userid / tmp_external_userid, requires auth
const MemberUpdateEntry = z
  .object({
    type: z.literal(1),
    userid: z.string().min(1).optional(),
    tmp_external_userid: z.string().min(1).optional(),
    auth: DocAuthSchema,
  })
  .superRefine(xorRefinement(["userid", "tmp_external_userid"]));

// Delete entry — type:1, XOR userid / tmp_external_userid, NO auth field
const MemberDeleteEntry = z
  .object({
    type: z.literal(1),
    userid: z.string().min(1).optional(),
    tmp_external_userid: z.string().min(1).optional(),
  })
  .superRefine(xorRefinement(["userid", "tmp_external_userid"]));

export function registerDocPermissionTools(
  server: McpServer,
  permissionApi: DocPermissionApi,
): void {
  server.registerTool(
    "doc_get_permission",
    {
      description:
        "Get a WeCom document's full permission configuration: access_rule, secure_setting (incl. nested watermark), doc_member_list (users incl. tmp_external_userid branch), and co_auth_list (department ACL). DOCID ONLY — does NOT accept formid (forms have no permission surface via this endpoint). Only works for documents created by the calling app (cross-app reads return error). DOC-SIDE shape DISTINCT from Drive's drive_get_file_permission: corp_internal_auth ∈ {1,2} (vs Drive {1,4,255}); watermark nested inside secure_setting (vs top-level in Drive); member list uses doc_member_list key (vs Drive file_member_list); member list supports tmp_external_userid (Drive does NOT); department ACL is separate co_auth_list (vs inlined in Drive); no inherit_father_auth (docs lack inheritance). Response includes enable_readonly_comment which is VISIBLE here but NOT writable via doc_set_security (admin-UI only).",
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
        corp_internal_auth: DocCorpAuthSchema.optional().describe(
          "Default auth for internal: 1=readonly, 2=read-write",
        ),
        enable_corp_external: z
          .boolean()
          .optional()
          .describe("Allow external users"),
        corp_external_auth: DocCorpAuthSchema.optional().describe(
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

  server.registerTool(
    "doc_set_member",
    {
      description:
        "Add, update, or remove member-level permissions on a WeCom document. Two independent batch lists: `update_file_member_list` upserts entries (adds new, updates auth on existing — auth required per entry); `del_file_member_list` removes entries (no auth field). Per-entry rules: type MUST be 1 (members only — departments go through doc_set_join_rule.co_auth_list); XOR userid ⊕ tmp_external_userid (exactly one populated, combining both or neither is invalid); auth ∈ {1 readonly, 2 read-write, 7 admin} on update entries. BATCH CAP 100 per list — each list enforced at zod level; caller must split larger batches. At least one of the two lists must be non-empty. FIELD-NAME ASYMMETRY: this WRITE endpoint uses `file_member_list` while the READ endpoint (doc_get_permission) uses `doc_member_list`. COMMON FLOW for admin setup: use auth=7 here first to grant admin, then call doc_set_join_rule with approve_only_by_admin=true (admin precondition server-enforced). Only operates on documents created by the calling app.",
      inputSchema: {
        docid: z.string().min(1).describe("Document ID (doc/sheet/smartsheet)"),
        update_file_member_list: z
          .array(MemberUpdateEntry)
          .max(BATCH_LIMITS.docMemberUpdate)
          .optional()
          .describe(
            `Upsert entries (≤ ${BATCH_LIMITS.docMemberUpdate}). Each: {type:1, userid XOR tmp_external_userid, auth:1|2|7}`,
          ),
        del_file_member_list: z
          .array(MemberDeleteEntry)
          .max(BATCH_LIMITS.docMemberUpdate)
          .optional()
          .describe(
            `Delete entries (≤ ${BATCH_LIMITS.docMemberUpdate}). Each: {type:1, userid XOR tmp_external_userid} — NO auth field`,
          ),
      },
    },
    wrapToolHandler((args) => {
      const hasUpdate =
        args.update_file_member_list !== undefined &&
        args.update_file_member_list.length > 0;
      const hasDel =
        args.del_file_member_list !== undefined &&
        args.del_file_member_list.length > 0;
      if (!hasUpdate && !hasDel) {
        throw new Error(
          "At least one of update_file_member_list or del_file_member_list must be non-empty",
        );
      }
      const body: DocSetMemberRequest = {
        docid: args.docid,
        ...(args.update_file_member_list !== undefined && {
          update_file_member_list: args.update_file_member_list,
        }),
        ...(args.del_file_member_list !== undefined && {
          del_file_member_list: args.del_file_member_list,
        }),
      };
      return permissionApi.setMember(body);
    }),
  );

  server.registerTool(
    "doc_set_security",
    {
      description:
        "Update a WeCom document's security settings: read-only-copy toggle and watermark configuration. PATCH semantics — all top-level and nested watermark fields optional. Sending watermark: {text: 'NEW'} updates only text; other watermark sub-fields (margin_type, show_visitor_name, show_text) retain prior values. watermark.margin_type ∈ {1=sparse, 2=dense}. READ/WRITE ASYMMETRY: `enable_readonly_comment` is VISIBLE via doc_get_permission but NOT writable here (admin-UI only per spec §4.4) — if a caller sends it, the MCP layer silently drops it (matching WeCom's server-side behavior). API-created documents default to disallowing readonly members from commenting; admins must enable via the web UI. ENDPOINT TYPO: WeCom uses `mod_doc_safty_setting` (safty, not safety) — preserved as-is. Only operates on documents created by the calling app.",
      inputSchema: {
        docid: z.string().min(1).describe("Document ID (doc/sheet/smartsheet)"),
        enable_readonly_copy: z
          .boolean()
          .optional()
          .describe("Allow read-only members to export/copy/print/download"),
        watermark: WatermarkPatch.optional().describe(
          "Partial watermark patch — each sub-field independently overwrites prior value. margin_type: 1=sparse, 2=dense",
        ),
      },
    },
    wrapToolHandler((args) => {
      const body: DocSetSecurityRequest = {
        docid: args.docid,
        ...(args.enable_readonly_copy !== undefined && {
          enable_readonly_copy: args.enable_readonly_copy,
        }),
        ...(args.watermark !== undefined && { watermark: args.watermark }),
      };
      // enable_readonly_comment is intentionally NOT in inputSchema; extras are
      // stripped by zod, so any caller attempt is silently dropped (spec §4.4).
      return permissionApi.setSecurity(body);
    }),
  );
}
