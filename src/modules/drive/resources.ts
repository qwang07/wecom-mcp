import { ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { FileApi } from "./api/file";
import type { SpaceApi } from "./api/space";
import type { SpaceCache } from "./cache";

export function registerDriveResources(
  server: McpServer,
  spaceApi: SpaceApi,
  fileApi: FileApi,
  spaceCache: SpaceCache,
): void {
  // List resource: all known Drive spaces (from local cache populated by
  // drive_create_space / drive_get_space_info / drive_rename_space).
  // WeCom has no list_spaces API, so this is the only way for LLMs to
  // enumerate spaces across sessions.
  server.registerResource(
    "drive-spaces-list",
    "wecom-drive://spaces",
    {
      description:
        "List of Drive spaces known to this MCP server. Populated by write-through from drive_create_space / drive_get_space_info / drive_rename_space, and auto-evicted by drive_dismiss_space. Each entry: {spaceid, space_name?, created_at?, last_fetched_at?, snapshot?}. WeCom has no list_spaces API — this list reflects only spaces the MCP has observed. Use drive_get_space_info(spaceid) to refresh details on demand.",
      mimeType: "application/json",
    },
    async (uri) => {
      const entries = await spaceCache.list();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(entries, null, 2),
          },
        ],
      };
    },
  );

  // Static resource: space info
  server.registerResource(
    "space-info",
    new ResourceTemplate("wecom-drive://spaces/{spaceid}", { list: undefined }),
    { description: "WeCom Drive space information and membership" },
    async (uri, variables) => {
      const spaceid = variables.spaceid as string;
      const result = await spaceApi.info({ spaceid });
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(result.space_info, null, 2),
          },
        ],
      };
    }
  );

  // Template resource: browse files in a space/folder
  server.registerResource(
    "file-list",
    new ResourceTemplate("wecom-drive://spaces/{spaceid}/files/{fatherid}", { list: undefined }),
    { description: "List files in a WeCom Drive space folder" },
    async (uri, variables) => {
      const spaceid = variables.spaceid as string;
      const fatherid = variables.fatherid as string;
      const result = await fileApi.list({
        spaceid,
        fatherid,
        sort_type: 1,
        start: 0,
        limit: 200,
      });
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(result.file_list, null, 2),
          },
        ],
      };
    }
  );

  // Template resource: file metadata
  server.registerResource(
    "file-info",
    new ResourceTemplate("wecom-drive://files/{fileid}", { list: undefined }),
    { description: "WeCom Drive file metadata" },
    async (uri, variables) => {
      const fileid = variables.fileid as string;
      const result = await fileApi.info({ fileid });
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(result.file_info, null, 2),
          },
        ],
      };
    }
  );
}
