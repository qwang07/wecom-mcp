import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { FileApi } from "../api/file";
import { formatMcpError } from "../errors";

export function registerFileTools(server: McpServer, api: FileApi): void {
  server.registerTool("wecom_file_list", {
    description: "List files in a WeCom Drive space folder. Returns paginated results.",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      spaceid: z.string().describe("Space ID"),
      fatherid: z.string().describe("Parent folder ID (use spaceid for root)"),
      sort_type: z.number().optional().describe("Sort: 1=name asc, 2=name desc, 3=size asc, 4=size desc, 5=mtime asc, 6=mtime desc"),
      start: z.number().optional().describe("Pagination offset (default 0)"),
      limit: z.number().optional().describe("Page size, max 1000"),
    },
  }, async (args) => {
    try {
      const result = await api.list(args);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_file_info", {
    description: "Get file metadata from WeCom Drive",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      fileid: z.string().describe("File ID"),
    },
  }, async (args) => {
    try {
      const result = await api.info(args);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_file_download", {
    description: "Get a temporary download URL for a WeCom Drive file. URL includes cookies valid for 2 hours.",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      fileid: z.string().describe("File ID to download"),
    },
    annotations: {
      readOnlyHint: true,
    },
  }, async (args) => {
    try {
      const result = await api.download(args);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_file_create", {
    description: "Create a folder or document in WeCom Drive. file_type: 1=folder, 3=doc, 4=sheet, 5=slides",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      spaceid: z.string().describe("Space ID"),
      fatherid: z.string().describe("Parent folder ID"),
      file_type: z.number().describe("1=folder, 3=doc, 4=sheet, 5=slides"),
      file_name: z.string().describe("File/folder name"),
    },
  }, async (args) => {
    try {
      const result = await api.create(args);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_file_upload", {
    description: "Upload a file to WeCom Drive (base64 encoded, for small files). For large files use chunked upload.",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      spaceid: z.string().describe("Space ID"),
      fatherid: z.string().describe("Parent folder ID"),
      file_name: z.string().describe("File name"),
      file_base64_content: z.string().describe("Base64-encoded file content"),
    },
  }, async (args) => {
    try {
      const result = await api.upload(args);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_file_rename", {
    description: "Rename a file or folder in WeCom Drive",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      fileid: z.string().describe("File ID"),
      new_name: z.string().describe("New file name"),
    },
  }, async (args) => {
    try {
      const result = await api.rename(args);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_file_move", {
    description: "Move files to a different folder in WeCom Drive",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      fatherid: z.string().describe("Destination folder ID"),
      fileid: z.array(z.string()).describe("Array of file IDs to move"),
      replace: z.boolean().optional().describe("Replace existing files with same name"),
    },
  }, async (args) => {
    try {
      const result = await api.move(args);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      return formatMcpError(err);
    }
  });

  server.registerTool("wecom_file_delete", {
    description: "Delete files from WeCom Drive (irreversible)",
    inputSchema: {
      userid: z.string().describe("Operator user ID"),
      fileid: z.array(z.string()).describe("Array of file IDs to delete"),
    },
    annotations: {
      destructiveHint: true,
    },
  }, async (args) => {
    try {
      await api.delete(args);
      return {
        content: [{ type: "text" as const, text: `Deleted ${args.fileid.length} file(s) successfully` }],
      };
    } catch (err) {
      return formatMcpError(err);
    }
  });
}
