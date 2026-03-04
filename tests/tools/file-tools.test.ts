import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerFileTools } from "../../src/tools/file-tools";
import type { FileApi } from "../../src/api/file";

function createMockFileApi(responses: Record<string, unknown>): FileApi {
  return new Proxy({} as FileApi, {
    get(_target, prop) {
      return async () => responses[prop as string] ?? {};
    },
  });
}

async function callTool(server: McpServer, name: string, args: Record<string, unknown>) {
  const tools = (server as unknown as { _registeredTools: Record<string, { handler: Function }> })
    ._registeredTools;
  const tool = tools[name];
  if (!tool) throw new Error(`Tool ${name} not registered`);
  return tool.handler(args, {});
}

describe("registerFileTools", () => {
  test("registers wecom_file_list tool", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    const api = createMockFileApi({
      list: { has_more: false, next_start: 0, file_list: { item: [{ fileid: "f1", file_name: "test.txt" }] } },
    });
    registerFileTools(server, api);

    const result = await callTool(server, "wecom_file_list", {
      userid: "u1",
      spaceid: "sp1",
      fatherid: "root",
    });

    expect(result.content[0].text).toContain("f1");
  });

  test("registers wecom_file_info tool", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    const api = createMockFileApi({
      info: { file_info: { fileid: "f1", file_name: "test.txt" } },
    });
    registerFileTools(server, api);

    const result = await callTool(server, "wecom_file_info", {
      userid: "u1",
      fileid: "f1",
    });

    expect(result.content[0].text).toContain("f1");
  });

  test("registers wecom_file_download tool", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    const api = createMockFileApi({
      download: { download_url: "https://dl.example.com/f1", cookie_name: "ck", cookie_value: "val" },
    });
    registerFileTools(server, api);

    const result = await callTool(server, "wecom_file_download", {
      userid: "u1",
      fileid: "f1",
    });

    expect(result.content[0].text).toContain("https://dl.example.com/f1");
  });

  test("registers wecom_file_create tool", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    const api = createMockFileApi({
      create: { fileid: "new_f" },
    });
    registerFileTools(server, api);

    const result = await callTool(server, "wecom_file_create", {
      userid: "u1",
      spaceid: "sp1",
      fatherid: "root",
      file_type: 1,
      file_name: "new_folder",
    });

    expect(result.content[0].text).toContain("new_f");
  });
});
