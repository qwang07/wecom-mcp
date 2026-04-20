import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { FileApi } from "../api/file";
import { wrapToolHandler } from "../../../errors";

export function registerFileTools(server: McpServer, api: FileApi): void {
  server.registerTool("wecom_file_list", {
    description: "List files in a WeCom Drive space folder. Returns paginated results.",
    inputSchema: {
      spaceid: z.string().describe("Space ID"),
      fatherid: z.string().describe("Parent folder ID (use spaceid for root)"),
      sort_type: z.number().optional().describe("Sort: 1=name asc, 2=name desc, 3=size asc, 4=size desc, 5=mtime asc, 6=mtime desc"),
      start: z.number().optional().describe("Pagination offset (default 0)"),
      limit: z.number().optional().describe("Page size, max 1000"),
    },
  }, wrapToolHandler((args) => api.list(args)));

  server.registerTool("wecom_file_info", {
    description: "Get file metadata from WeCom Drive",
    inputSchema: {
      fileid: z.string().describe("File ID"),
    },
  }, wrapToolHandler((args) => api.info(args)));

  server.registerTool("wecom_file_download", {
    description: "Get a temporary download URL for a WeCom Drive file. URL includes cookies valid for 2 hours.",
    inputSchema: {
      fileid: z.string().describe("File ID to download"),
    },
    annotations: {
      readOnlyHint: true,
    },
  }, wrapToolHandler((args) => api.download(args)));

  server.registerTool("wecom_file_create", {
    description: "Create a folder or document in WeCom Drive. file_type: 1=folder, 3=doc, 4=sheet, 5=slides",
    inputSchema: {
      spaceid: z.string().describe("Space ID"),
      fatherid: z.string().describe("Parent folder ID"),
      file_type: z.number().describe("1=folder, 3=doc, 4=sheet, 5=slides"),
      file_name: z.string().describe("File/folder name"),
    },
  }, wrapToolHandler((args) => api.create(args)));

  server.registerTool("wecom_file_upload", {
    description: "Upload a file to WeCom Drive (base64 encoded, for small files). For large files use chunked upload.",
    inputSchema: {
      spaceid: z.string().describe("Space ID"),
      fatherid: z.string().describe("Parent folder ID"),
      file_name: z.string().describe("File name"),
      file_base64_content: z.string().describe("Base64-encoded file content"),
    },
  }, wrapToolHandler((args) => api.upload(args)));

  server.registerTool("wecom_file_rename", {
    description: "Rename a file or folder in WeCom Drive",
    inputSchema: {
      fileid: z.string().describe("File ID"),
      new_name: z.string().describe("New file name"),
    },
  }, wrapToolHandler((args) => api.rename(args)));

  server.registerTool("wecom_file_move", {
    description: "Move files to a different folder in WeCom Drive",
    inputSchema: {
      fatherid: z.string().describe("Destination folder ID"),
      fileid: z.array(z.string()).describe("Array of file IDs to move"),
      replace: z.boolean().optional().describe("Replace existing files with same name"),
    },
  }, wrapToolHandler((args) => api.move(args)));

  server.registerTool("wecom_file_delete", {
    description: "Delete files from WeCom Drive (irreversible)",
    inputSchema: {
      fileid: z.array(z.string()).describe("Array of file IDs to delete"),
    },
    annotations: {
      destructiveHint: true,
    },
  }, wrapToolHandler(
    (args) => api.delete(args),
    (_result, args) => `Deleted ${args.fileid.length} file(s) successfully`,
  ));
}
