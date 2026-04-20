import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PermissionApi } from "../api/permission";
import { wrapToolHandler } from "../../../errors";
import { AuthInfoSchema, SpaceAclDelEntrySchema } from "../../../schemas/auth";
import {
  AUTH_ALLOWED_SPACE_ACL_ADD,
  validateAuthValue,
} from "../../../util/validators";

// Legacy inline schema retained temporarily for tools that T-B.15..22 will migrate.
const authInfoSchema = z.array(
  z.object({
    type: z.number().describe("1=member, 2=department"),
    userid: z.string().optional().describe("User ID (when type=1)"),
    departmentid: z.number().optional().describe("Department ID (when type=2)"),
    auth: z.number().describe("Permission level"),
  }),
);

export function registerPermissionTools(server: McpServer, api: PermissionApi): void {
  server.registerTool(
    "drive_space_acl_add",
    {
      description:
        "Add members or departments to a WeCom Drive space's permission list. auth ∈ {1=download, 7=admin}; preview (4) is NOT grantable via ACL — use drive_space_create. Departments cannot be admins (auth=7 rejected for type=2).",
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
          validateAuthValue(entry.auth, AUTH_ALLOWED_SPACE_ACL_ADD, "drive_space_acl_add");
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
    "drive_space_acl_del",
    {
      description:
        "Remove one or more members/departments from a WeCom Drive space's permission list. Removal is total — no auth-level change. Irreversible: re-add via drive_space_acl_add to restore.",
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

  server.registerTool("wecom_space_setting", {
    description: "Configure WeCom Drive space security settings (watermark, sharing, member management)",
    inputSchema: {
      spaceid: z.string().describe("Space ID"),
      enable_watermark: z.boolean().optional().describe("Enable watermark"),
      add_member_only_admin: z.boolean().optional().describe("Only admin can add members"),
      enable_share_url: z.boolean().optional().describe("Enable share URL"),
      share_url_no_approve: z.boolean().optional().describe("Share URL without approval"),
      share_url_no_approve_default_auth: z.number().optional().describe("Default permission for unapproved share"),
    },
  }, wrapToolHandler(
    (args) => api.spaceSetting(args as Parameters<typeof api.spaceSetting>[0]),
    () => "Space settings updated",
  ));

  server.registerTool("wecom_space_share", {
    description: "Get a share/invitation URL for a WeCom Drive space",
    inputSchema: {
      spaceid: z.string().describe("Space ID"),
    },
    annotations: { readOnlyHint: true },
  }, wrapToolHandler((args) => api.spaceShare(args)));

  server.registerTool("wecom_file_acl_add", {
    description: "Add permission entries to a WeCom Drive file",
    inputSchema: {
      fileid: z.string().describe("File ID"),
      auth_info: authInfoSchema.describe("Access control entries"),
    },
  }, wrapToolHandler(
    (args) => api.fileAclAdd(args as Parameters<typeof api.fileAclAdd>[0]),
    () => "File ACL updated",
  ));

  server.registerTool("wecom_file_acl_del", {
    description: "Remove permission entries from a WeCom Drive file",
    inputSchema: {
      fileid: z.string().describe("File ID"),
      auth_info: authInfoSchema.describe("Access control entries to remove"),
    },
    annotations: { destructiveHint: true },
  }, wrapToolHandler(
    (args) => api.fileAclDel(args as Parameters<typeof api.fileAclDel>[0]),
    () => "File ACL entries removed",
  ));

  server.registerTool("wecom_file_permission", {
    description: "Get current permission/ACL information for a WeCom Drive file",
    inputSchema: {
      fileid: z.string().describe("File ID"),
    },
    annotations: { readOnlyHint: true },
  }, wrapToolHandler((args) => api.filePermission(args)));

  server.registerTool("wecom_file_setting", {
    description: "Configure sharing settings for a WeCom Drive file",
    inputSchema: {
      fileid: z.string().describe("File ID"),
      auth_scope: z.number().describe("Sharing scope"),
      auth: z.number().optional().describe("Permission level"),
    },
  }, wrapToolHandler(
    (args) => api.fileSetting(args as Parameters<typeof api.fileSetting>[0]),
    () => "File sharing settings updated",
  ));

  server.registerTool("wecom_file_share", {
    description: "Get a share URL for a WeCom Drive file",
    inputSchema: {
      fileid: z.string().describe("File ID"),
    },
    annotations: { readOnlyHint: true },
  }, wrapToolHandler((args) => api.fileShare(args)));
}
