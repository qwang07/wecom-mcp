import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PermissionApi } from "../api/permission";
import { wrapToolHandler } from "../../../errors";
import {
  AuthInfoSchema,
  FileAclDelEntrySchema,
  FileAclEntrySchema,
  SpaceAclDelEntrySchema,
} from "../../../schemas/auth";
import { FileAuthScopeSchema, ShareUrlAuthSchema } from "../../../schemas/drive";
import {
  AUTH_ALLOWED_SPACE_ACL_ADD,
  deprecatedFieldsWarning,
  validateAuthValue,
} from "../../../util/validators";

const FILE_ACL_DEPRECATION_HINT =
  "file-level permissions will transition to userid-only in a future API revision";
const warnFileAclDeprecatedFields = deprecatedFieldsWarning(
  ["type", "departmentid"],
  FILE_ACL_DEPRECATION_HINT,
);

export function registerPermissionTools(server: McpServer, api: PermissionApi): void {
  server.registerTool(
    "drive_add_space_acl",
    {
      description:
        "Add members or departments to a WeCom Drive space's permission list. auth ∈ {1=download, 7=admin}; preview (4) is NOT grantable via ACL — use drive_create_space. Departments cannot be admins (auth=7 rejected for type=2).",
      inputSchema: {
        spaceid: z.string().describe("Space ID"),
        auth_info: z
          .array(AuthInfoSchema)
          .min(1)
          .describe(
            "Access control entries (at least one). Each: {type: 1|2, userid or departmentid (XOR), auth: 1 or 7}",
          ),
      },
    },
    wrapToolHandler(
      (args) => {
        for (const entry of args.auth_info) {
          validateAuthValue(entry.auth, AUTH_ALLOWED_SPACE_ACL_ADD, "drive_add_space_acl");
          if (entry.type === 2 && entry.auth === 7) {
            throw new Error(
              "Departments (type=2) cannot be granted admin auth (auth=7); only user entries (type=1) may be admins",
            );
          }
        }
        return api.spaceAclAdd({ spaceid: args.spaceid, auth_info: args.auth_info });
      },
      () => "Space ACL updated successfully",
    ),
  );

  server.registerTool(
    "drive_delete_space_acl",
    {
      description:
        "Remove one or more members/departments from a WeCom Drive space's permission list. Removal is total — no auth-level change. Irreversible: re-add via drive_add_space_acl to restore.",
      inputSchema: {
        spaceid: z.string().describe("Space ID"),
        auth_info: z
          .array(SpaceAclDelEntrySchema)
          .min(1)
          .describe(
            "Entries to remove (at least one). Each: {type: 1|2, userid or departmentid (XOR)}. No `auth` field — removal is total.",
          ),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler(
      (args) =>
        api.spaceAclDel({
          spaceid: args.spaceid,
          auth_info: args.auth_info.map((entry) => ({
            type: entry.type,
            userid: entry.userid,
            departmentid: entry.departmentid,
          })),
        }),
      () => "Space ACL entries removed",
    ),
  );

  server.registerTool(
    "drive_update_space_setting",
    {
      description:
        "Update security/sharing settings for a WeCom Drive space (PATCH semantics — omitted fields retain prior values). Can only update spaces created by the same app. UI-only fields (add_member_only_admin, enable_share_url, enable_share_external*) are NOT writable here. enable_watermark=true on Standard tier returns 640016.",
      inputSchema: {
        spaceid: z.string().describe("Space ID"),
        enable_watermark: z
          .boolean()
          .optional()
          .describe("Watermark (Pro only; Standard tier returns 640016)"),
        enable_confidential_mode: z.boolean().optional().describe("Confidential mode"),
        share_url_no_approve: z
          .boolean()
          .optional()
          .describe("Whether link-joiners bypass approval"),
        share_url_no_approve_default_auth: ShareUrlAuthSchema.optional().describe(
          "Default permission for no-approve joiners: 1=download, 2=edit, 4=preview, 5=upload+download, 200=custom",
        ),
        default_file_scope: z
          .union([z.literal(1), z.literal(2)])
          .optional()
          .describe("Default file visibility: 1=members only, 2=corp-wide"),
        ban_share_external: z
          .boolean()
          .optional()
          .describe("Whether to prohibit sharing externally"),
      },
    },
    wrapToolHandler(
      (args) =>
        api.spaceSetting({
          spaceid: args.spaceid,
          enable_watermark: args.enable_watermark,
          enable_confidential_mode: args.enable_confidential_mode,
          share_url_no_approve: args.share_url_no_approve,
          share_url_no_approve_default_auth: args.share_url_no_approve_default_auth,
          default_file_scope: args.default_file_scope,
          ban_share_external: args.ban_share_external,
        }),
      () => "Space settings updated",
    ),
  );

  server.registerTool(
    "drive_share_space",
    {
      description:
        "Get the invitation/share URL for a WeCom Drive space. Requires enable_share_url=true in the space's secure_setting (configured in admin UI, not via API). Response field: space_share_url.",
      inputSchema: {
        spaceid: z.string().describe("Space ID"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) => api.spaceShare({ spaceid: args.spaceid })),
  );

  server.registerTool(
    "drive_add_file_acl",
    {
      description:
        "Add permission entries to a single WeCom Drive file. auth=1 only (read-only tier). userid is required unconditionally per spec. type and departmentid are deprecated — file-level permissions will transition to userid-only in a future API revision.",
      inputSchema: {
        fileid: z.string().describe("File ID"),
        auth_info: z
          .array(FileAclEntrySchema)
          .min(1)
          .describe(
            "Permission entries (at least one). Each: {type: 1|2 (DEPRECATED), userid (required), departmentid? (DEPRECATED), auth: 1}",
          ),
      },
    },
    wrapToolHandler(
      (args) => {
        for (const entry of args.auth_info) {
          warnFileAclDeprecatedFields(entry);
        }
        return api.fileAclAdd({
          fileid: args.fileid,
          auth_info: args.auth_info,
        });
      },
      () => "File ACL updated",
    ),
  );

  server.registerTool(
    "drive_delete_file_acl",
    {
      description:
        "Remove permission entries from a single WeCom Drive file. Mirrors drive_add_file_acl minus auth. userid required unconditionally. type and departmentid are deprecated — file-level permissions will transition to userid-only in a future API revision.",
      inputSchema: {
        fileid: z.string().describe("File ID"),
        auth_info: z
          .array(FileAclDelEntrySchema)
          .min(1)
          .describe(
            "Entries to remove (at least one). Each: {type: 1|2 (DEPRECATED), userid (required), departmentid? (DEPRECATED)}. No `auth` field.",
          ),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler(
      (args) => {
        for (const entry of args.auth_info) {
          warnFileAclDeprecatedFields(entry);
        }
        return api.fileAclDel({
          fileid: args.fileid,
          auth_info: args.auth_info.map((entry) => ({
            type: entry.type,
            userid: entry.userid,
            departmentid: entry.departmentid,
          })),
        });
      },
      () => "File ACL entries removed",
    ),
  );

  server.registerTool(
    "drive_get_file_permission",
    {
      description:
        "Get full permission state of a WeCom Drive file or folder: share_range, secure_setting, inherit_father_auth, watermark, plus member_list (for folders) or file_member_list (for files), and optional co_auth_list (department shares). share_range auth values are opaque integers — not restricted to 1/4/255.",
      inputSchema: {
        fileid: z.string().describe("File or folder ID"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) => api.filePermission({ fileid: args.fileid })),
  );

  server.registerTool(
    "drive_update_file_setting",
    {
      description:
        "Set a WeCom Drive file's share-scope and permission tier. auth_scope ∈ {1..5}: 1=specific people, 2=corp-internal, 3=corp-external, 4=corp-internal-approval, 5=corp-external-approval. auth ∈ {1, 4} only (1=view+download, 4=preview — Pro-only, regular files only). admin-level auth=7 is NOT accepted here — that's space-level via drive_add_space_acl.",
      inputSchema: {
        fileid: z.string().describe("File ID"),
        auth_scope: FileAuthScopeSchema.describe(
          "Sharing scope: 1=specific, 2=corp-internal, 3=corp-external, 4=corp-internal-approval, 5=corp-external-approval",
        ),
        auth: z
          .union([z.literal(1), z.literal(4)])
          .optional()
          .describe(
            "Permission tier (optional; omit to keep prior value). 1=view+download, 4=preview (Pro, regular files only). auth=7 is NOT valid here.",
          ),
      },
    },
    wrapToolHandler(
      (args) =>
        api.fileSetting({
          fileid: args.fileid,
          auth_scope: args.auth_scope,
          auth: args.auth,
        }),
      () => "File sharing settings updated",
    ),
  );

  server.registerTool(
    "drive_share_file",
    {
      description:
        "Get a shareable URL for a WeCom Drive file. Access is governed by the file's auth_scope (configured via drive_update_file_setting). Response field: share_url (singular, no space_ prefix).",
      inputSchema: {
        fileid: z.string().describe("File ID"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) => api.fileShare({ fileid: args.fileid })),
  );
}
