import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PermissionApi } from "../api/permission";
import { formatMcpError } from "../errors";

export function registerPermissionTools(server: McpServer, api: PermissionApi): void {
  server.registerTool("wecom_space_acl_add", {
    description: "Add members or departments to a WeCom Drive space",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      spaceid: z.string().describe("Space ID"),
      auth_info: z.array(z.object({
        type: z.number().describe("1=member, 2=department"),
        userid: z.string().optional().describe("User ID (when type=1)"),
        departmentid: z.number().optional().describe("Department ID (when type=2)"),
        auth: z.number().describe("Permission level"),
      })).describe("Access control entries"),
    },
  }, async (args) => {
    try {
      await api.spaceAclAdd(args as Parameters<typeof api.spaceAclAdd>[0]);
      return { content: [{ type: "text" as const, text: "Space ACL updated successfully" }] };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_space_acl_del", {
    description: "Remove members or departments from a WeCom Drive space",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      spaceid: z.string().describe("Space ID"),
      auth_info: z.array(z.object({
        type: z.number().describe("1=member, 2=department"),
        userid: z.string().optional().describe("User ID (when type=1)"),
        departmentid: z.number().optional().describe("Department ID (when type=2)"),
        auth: z.number().describe("Permission level"),
      })).describe("Access control entries to remove"),
    },
    annotations: { destructiveHint: true },
  }, async (args) => {
    try {
      await api.spaceAclDel(args as Parameters<typeof api.spaceAclDel>[0]);
      return { content: [{ type: "text" as const, text: "Space ACL entries removed" }] };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_space_setting", {
    description: "Configure WeCom Drive space security settings (watermark, sharing, member management)",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      spaceid: z.string().describe("Space ID"),
      enable_watermark: z.boolean().optional().describe("Enable watermark"),
      add_member_only_admin: z.boolean().optional().describe("Only admin can add members"),
      enable_share_url: z.boolean().optional().describe("Enable share URL"),
      share_url_no_approve: z.boolean().optional().describe("Share URL without approval"),
      share_url_no_approve_default_auth: z.number().optional().describe("Default permission for unapproved share"),
    },
  }, async (args) => {
    try {
      await api.spaceSetting(args as Parameters<typeof api.spaceSetting>[0]);
      return { content: [{ type: "text" as const, text: "Space settings updated" }] };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_space_share", {
    description: "Get a share/invitation URL for a WeCom Drive space",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      spaceid: z.string().describe("Space ID"),
    },
    annotations: { readOnlyHint: true },
  }, async (args) => {
    try {
      const result = await api.spaceShare(args);
      return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_file_acl_add", {
    description: "Add permission entries to a WeCom Drive file",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      fileid: z.string().describe("File ID"),
      auth_info: z.array(z.object({
        type: z.number().describe("1=member, 2=department"),
        userid: z.string().optional().describe("User ID (when type=1)"),
        departmentid: z.number().optional().describe("Department ID (when type=2)"),
        auth: z.number().describe("Permission level"),
      })).describe("Access control entries"),
    },
  }, async (args) => {
    try {
      await api.fileAclAdd(args as Parameters<typeof api.fileAclAdd>[0]);
      return { content: [{ type: "text" as const, text: "File ACL updated" }] };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_file_acl_del", {
    description: "Remove permission entries from a WeCom Drive file",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      fileid: z.string().describe("File ID"),
      auth_info: z.array(z.object({
        type: z.number().describe("1=member, 2=department"),
        userid: z.string().optional().describe("User ID (when type=1)"),
        departmentid: z.number().optional().describe("Department ID (when type=2)"),
        auth: z.number().describe("Permission level"),
      })).describe("Access control entries to remove"),
    },
    annotations: { destructiveHint: true },
  }, async (args) => {
    try {
      await api.fileAclDel(args as Parameters<typeof api.fileAclDel>[0]);
      return { content: [{ type: "text" as const, text: "File ACL entries removed" }] };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_file_permission", {
    description: "Get current permission/ACL information for a WeCom Drive file",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      fileid: z.string().describe("File ID"),
    },
    annotations: { readOnlyHint: true },
  }, async (args) => {
    try {
      const result = await api.filePermission(args);
      return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_file_setting", {
    description: "Configure sharing settings for a WeCom Drive file",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      fileid: z.string().describe("File ID"),
      auth_scope: z.number().describe("Sharing scope"),
      auth: z.number().optional().describe("Permission level"),
    },
  }, async (args) => {
    try {
      await api.fileSetting(args as Parameters<typeof api.fileSetting>[0]);
      return { content: [{ type: "text" as const, text: "File sharing settings updated" }] };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_file_share", {
    description: "Get a share URL for a WeCom Drive file",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      fileid: z.string().describe("File ID"),
    },
    annotations: { readOnlyHint: true },
  }, async (args) => {
    try {
      const result = await api.fileShare(args);
      return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err) {
      return formatMcpError(err);
    }
  });
}
