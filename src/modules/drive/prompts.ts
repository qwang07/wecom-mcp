import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export function registerDrivePrompts(server: McpServer): void {
  server.registerPrompt(
    "organize-space",
    {
      description: "Generate a plan to organize files in a WeCom Drive space",
      argsSchema: {
        spaceid: z.string().describe("Space ID to organize"),
      },
    },
    async (args) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Please analyze the files in WeCom Drive space "${args.spaceid}" and suggest an organization plan.

Steps:
1. Use drive_list_files to list files in the space (spaceid: "${args.spaceid}", fatherid: "${args.spaceid}", sort_type: 1, start: 0, limit: 1000)
2. Analyze file types, names, and modification dates
3. Suggest a folder structure for better organization
4. Propose specific file moves using drive_move_file

Please provide a clear, actionable plan.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "share-file",
    {
      description: "Step-by-step guide to share a WeCom Drive file",
      argsSchema: {
        fileid: z.string().describe("File ID to share"),
      },
    },
    async (args) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Help me share the WeCom Drive file "${args.fileid}".

Steps:
1. Use drive_get_file_info to get file details (fileid: "${args.fileid}")
2. Use drive_get_file_permission to check current permissions
3. Ask me who to share with and what permission level
4. Use drive_add_file_acl to grant access
5. Use drive_share_file to generate a share URL

Guide me through each step.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "audit-permissions",
    {
      description: "Audit and report on permissions for a WeCom Drive space",
      argsSchema: {
        spaceid: z.string().describe("Space ID to audit"),
      },
    },
    async (args) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Perform a permission audit on WeCom Drive space "${args.spaceid}".

Steps:
1. Use drive_get_space_info to get space members and permissions (spaceid: "${args.spaceid}")
2. Use drive_list_files to enumerate files (spaceid: "${args.spaceid}", fatherid: "${args.spaceid}", sort_type: 1, start: 0, limit: 1000)
3. For each file, use drive_get_file_permission to check access controls
4. Generate a summary report including:
   - Space-level permissions (who has access and at what level)
   - Files with custom permissions differing from space defaults
   - Any potential security concerns (overly broad access)
   - Recommendations for permission cleanup`,
          },
        },
      ],
    }),
  );
}
