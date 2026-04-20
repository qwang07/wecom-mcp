import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerSpaceTools } from "../../src/modules/drive/tools/space-tools";
import { spaceApi, callTool, ADMIN_USERID } from "../setup";

describe("space tools (real API)", () => {
  test("wecom_space_create -> info -> rename -> dismiss via MCP tools", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    registerSpaceTools(server, spaceApi, ADMIN_USERID);

    // create (admin auto-injected)
    const createResult = await callTool(server, "wecom_space_create", {
      space_name: "test-space-tools",
    });
    expect(createResult.isError).toBeUndefined();
    const createData = JSON.parse(createResult.content[0].text);
    const spaceid = createData.spaceid;
    expect(spaceid).toBeTruthy();

    try {
      // info
      const infoResult = await callTool(server, "wecom_space_info", { spaceid });
      expect(infoResult.content[0].text).toContain(spaceid);

      // rename
      const renameResult = await callTool(server, "wecom_space_rename", {
        spaceid,
        space_name: "test-space-tools-renamed",
      });
      expect(renameResult.content[0].text).toContain("renamed");

      // dismiss
      const dismissResult = await callTool(server, "wecom_space_dismiss", { spaceid });
      expect(dismissResult.content[0].text).toContain("dismissed");
    } catch (err) {
      // cleanup on failure
      await spaceApi.dismiss({ spaceid }).catch(() => {});
      throw err;
    }
  });
});
