import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerFileTools } from "../../src/modules/drive/tools/file-tools";
import { spaceApi, fileApi, callTool, ADMIN_USERID } from "../setup";

describe("file tools (real API)", () => {
  let spaceid: string;
  let server: McpServer;

  beforeAll(async () => {
    const result = await spaceApi.create({ space_name: "test-file-tools", auth_info: [{ type: 1, userid: ADMIN_USERID, auth: 7 }] });
    spaceid = result.spaceid;

    server = new McpServer({ name: "test", version: "0.1.0" });
    registerFileTools(server, fileApi);
  });

  afterAll(async () => {
    try {
      if (spaceid) {
        await spaceApi.dismiss({ spaceid });
      }
    } catch {
      // best-effort cleanup
    }
  });

  test("wecom_file_create creates a folder via MCP tool", async () => {
    const result = await callTool(server, "wecom_file_create", {
      spaceid,
      fatherid: spaceid,
      file_type: 1,
      file_name: "tool-test-folder",
    });
    expect(result.isError).toBeUndefined();
    const data = JSON.parse(result.content[0].text);
    expect(data.fileid).toBeTruthy();
  });

  test("wecom_file_list lists files via MCP tool", async () => {
    const result = await callTool(server, "wecom_file_list", {
      spaceid,
      fatherid: spaceid,
    });
    expect(result.isError).toBeUndefined();
    const data = JSON.parse(result.content[0].text);
    expect(data.file_list.item.length).toBeGreaterThan(0);
  });

  test("wecom_file_upload uploads a file via MCP tool", async () => {
    const content = Buffer.from("mcp tool test").toString("base64");
    const result = await callTool(server, "wecom_file_upload", {
      spaceid,
      fatherid: spaceid,
      file_name: "tool-test.txt",
      file_base64_content: content,
    });
    expect(result.isError).toBeUndefined();
    const data = JSON.parse(result.content[0].text);
    expect(data.fileid).toBeTruthy();

    // verify info
    const infoResult = await callTool(server, "wecom_file_info", {
      fileid: data.fileid,
    });
    expect(infoResult.content[0].text).toContain(data.fileid);

    // verify download
    const dlResult = await callTool(server, "wecom_file_download", {
      fileid: data.fileid,
    });
    expect(dlResult.isError).toBeUndefined();
    const dlData = JSON.parse(dlResult.content[0].text);
    expect(dlData.download_url).toBeTruthy();

    // delete
    const delResult = await callTool(server, "wecom_file_delete", {
      fileid: [data.fileid],
    });
    expect(delResult.content[0].text).toContain("successfully");
  });
});
