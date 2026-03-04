import { ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { FileApi } from "../api/file";
import type { SpaceApi } from "../api/space";

export function registerDriveResources(
  server: McpServer,
  spaceApi: SpaceApi,
  fileApi: FileApi,
  defaultUserid: string
): void {
  // Static resource: space info
  server.registerResource(
    "space-info",
    new ResourceTemplate("wecom-drive://spaces/{spaceid}", { list: undefined }),
    { description: "WeCom Drive space information and membership" },
    async (uri, variables) => {
      const spaceid = variables.spaceid as string;
      const result = await spaceApi.info({ userid: defaultUserid, spaceid });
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
        userid: defaultUserid,
        spaceid,
        fatherid,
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
      const result = await fileApi.info({ userid: defaultUserid, fileid });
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
