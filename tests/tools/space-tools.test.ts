import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerSpaceTools } from "../../src/tools/space-tools";
import type { SpaceApi } from "../../src/api/space";

function createMockSpaceApi(response: unknown): SpaceApi {
  const handler = async () => response as ReturnType<SpaceApi[keyof SpaceApi]>;
  return {
    create: handler,
    info: handler,
    rename: handler,
    dismiss: handler,
  } as unknown as SpaceApi;
}

async function callTool(server: McpServer, name: string, args: Record<string, unknown>) {
  const tools = (server as unknown as { _registeredTools: Record<string, { handler: Function }> })
    ._registeredTools;
  const tool = tools[name];
  if (!tool) throw new Error(`Tool ${name} not registered`);
  return tool.handler(args, {});
}

describe("registerSpaceTools", () => {
  test("registers wecom_space_create tool", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    const api = createMockSpaceApi({ spaceid: "sp_new" });
    registerSpaceTools(server, api);

    const result = await callTool(server, "wecom_space_create", {
      userid: "u1",
      space_name: "Test Space",
    });

    expect(result.content[0].text).toContain("sp_new");
  });

  test("registers wecom_space_info tool", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    const api = createMockSpaceApi({
      space_info: { spaceid: "sp1", space_name: "Test", auth_list: { auth_info: [], quit_userid: [] } },
    });
    registerSpaceTools(server, api);

    const result = await callTool(server, "wecom_space_info", {
      userid: "u1",
      spaceid: "sp1",
    });

    expect(result.content[0].text).toContain("sp1");
  });

  test("registers wecom_space_rename tool", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    const api = createMockSpaceApi({});
    registerSpaceTools(server, api);

    const result = await callTool(server, "wecom_space_rename", {
      userid: "u1",
      spaceid: "sp1",
      space_name: "New Name",
    });

    expect(result.content[0].text).toContain("renamed");
  });

  test("registers wecom_space_dismiss tool", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    const api = createMockSpaceApi({});
    registerSpaceTools(server, api);

    const result = await callTool(server, "wecom_space_dismiss", {
      userid: "u1",
      spaceid: "sp1",
    });

    expect(result.content[0].text).toContain("dismissed");
  });
});
