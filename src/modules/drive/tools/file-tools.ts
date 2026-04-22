import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { FileApi } from "../api/file";
import { wrapToolHandler } from "../../../errors";
import { FileCreateTypeSchema, FileSortTypeSchema } from "../../../schemas/drive";

// 10 MiB raw => ceil(10*1024*1024 / 3) * 4 = 13,981,016 base64 chars.
const MAX_BASE64_UPLOAD_LEN = 13_981_016;

export function registerFileTools(server: McpServer, api: FileApi): void {
  server.registerTool(
    "drive_list_files",
    {
      description:
        "List files and subfolders directly under a folder in a WeCom Drive space. Paginated; does NOT recurse.",
      inputSchema: {
        spaceid: z.string().describe("Space ID"),
        fatherid: z.string().describe("Parent folder ID (use spaceid for root)"),
        sort_type: FileSortTypeSchema.describe(
          "Sort: 1=name asc, 2=name desc, 3=size asc, 4=size desc, 5=mtime asc, 6=mtime desc",
        ),
        start: z
          .number()
          .int()
          .nonnegative()
          .describe("Pagination offset. First call: 0. Subsequent: use prior response's next_start"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(1000)
          .describe("Page size (1..1000)"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) =>
      api.list({
        spaceid: args.spaceid,
        fatherid: args.fatherid,
        sort_type: args.sort_type,
        start: args.start,
        limit: args.limit,
      }),
    ),
  );

  server.registerTool(
    "drive_get_file_info",
    {
      description:
        "Get metadata for a single file or folder in a WeCom Drive space. Returns FileItem; url is present for WeDoc types (3/4/5/6).",
      inputSchema: {
        fileid: z.string().describe("File ID"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) => api.info(args)),
  );

  server.registerTool(
    "drive_download_file",
    {
      description:
        "Get a temporary download URL for a WeCom Drive regular file (file_type=2). URL + cookie valid for 2 hours. WeDoc types (3/4/5/6) are not downloadable — use file_info/file_list url field instead.",
      inputSchema: {
        fileid: z.string().describe("Regular-file fileid only. WeDoc types are rejected by WeCom."),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) => api.download({ fileid: args.fileid })),
  );

  server.registerTool(
    "drive_create_file",
    {
      description:
        "Create a folder, document, or spreadsheet in a WeCom Drive space. file_type: 1=folder, 3=doc, 4=sheet. For regular files (file_type=2) use file_upload. Note: files created here cannot be edited via Doc APIs — use doc_create for API-manageable docs.",
      inputSchema: {
        spaceid: z.string().describe("Space ID"),
        fatherid: z.string().describe("Parent folder ID (use spaceid for root)"),
        file_type: FileCreateTypeSchema.describe("1=folder, 3=doc, 4=sheet"),
        file_name: z
          .string()
          .min(1)
          .max(255)
          .describe("File or folder name (≤255 chars; Chinese characters count as 2)"),
      },
    },
    wrapToolHandler((args) =>
      api.create({
        spaceid: args.spaceid,
        fatherid: args.fatherid,
        file_type: args.file_type,
        file_name: args.file_name,
      }),
    ),
  );

  server.registerTool(
    "drive_upload_file",
    {
      description:
        "Upload a single file (≤10 MB) to a WeCom Drive space as raw base64. Chunked upload (>10 MB) is intentionally not exposed. NOTE: file_base64_content must be raw base64 WITHOUT data:... URI prefix.",
      inputSchema: {
        spaceid: z.string().describe("Space ID"),
        fatherid: z.string().describe("Parent folder ID (use spaceid for root)"),
        file_name: z
          .string()
          .min(1)
          .max(255)
          .describe("File name (≤255 chars; Chinese characters count as 2)"),
        file_base64_content: z
          .string()
          .min(1)
          .refine((s) => !s.startsWith("data:"), {
            message:
              "file_base64_content must be raw base64 (strip the data:...;base64, URI prefix)",
          })
          .refine((s) => s.length <= MAX_BASE64_UPLOAD_LEN, {
            message: "file_base64_content exceeds the 10 MB raw-bytes upload limit",
          })
          .describe("Raw base64 (no data:... prefix), ≤10 MB raw bytes"),
      },
    },
    wrapToolHandler((args) =>
      api.upload({
        spaceid: args.spaceid,
        fatherid: args.fatherid,
        file_name: args.file_name,
        file_base64_content: args.file_base64_content,
      }),
    ),
  );

  server.registerTool(
    "drive_rename_file",
    {
      description:
        "Rename a file or folder in a WeCom Drive space. Returns updated file metadata (Omit<FileItem, 'url'>); call drive_get_file_info afterward if you need the URL for WeDoc types.",
      inputSchema: {
        fileid: z.string().describe("File ID"),
        new_name: z
          .string()
          .min(1)
          .max(255)
          .describe("New file name (≤255 chars; Chinese characters count as 2)"),
      },
    },
    wrapToolHandler((args) =>
      api.rename({ fileid: args.fileid, new_name: args.new_name }),
    ),
  );

  server.registerTool(
    "drive_move_file",
    {
      description:
        "Move one or more files/folders to a new parent folder in a WeCom Drive space. Batch-capable.",
      inputSchema: {
        fatherid: z
          .string()
          .describe("Destination folder fileid (use spaceid for root)"),
        fileid: z
          .array(z.string().min(1))
          .min(1)
          .describe("File or folder IDs to move (at least one)"),
        replace: z
          .boolean()
          .optional()
          .describe(
            "true = overwrite name collisions; false (default) = auto-rename as \"xxx(1).ext\"",
          ),
      },
    },
    wrapToolHandler((args) =>
      api.move({
        fatherid: args.fatherid,
        fileid: args.fileid,
        replace: args.replace,
      }),
    ),
  );

  server.registerTool(
    "drive_delete_file",
    {
      description:
        "Delete one or more files/folders from a WeCom Drive space. Irreversible. Folder deletion cascades into contents.",
      inputSchema: {
        fileid: z
          .array(z.string().min(1))
          .min(1)
          .describe("File or folder IDs to delete (at least one)"),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler(
      (args) => api.delete({ fileid: args.fileid }),
      (_result, args) => `Deleted ${args.fileid.length} file(s) successfully`,
    ),
  );
}
