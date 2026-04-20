import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerSpaceTools } from "../../../../src/modules/drive/tools/space-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { SpaceApi } from "../../../../src/modules/drive/api/space";
import type {
  SpaceRenameRequest,
  WeComBaseResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type RenameFn = (params: SpaceRenameRequest) => Promise<WeComBaseResponse>;

function stubApi(rename: RenameFn): SpaceApi {
  const notMocked = async () => {
    throw new Error("SpaceApi method not mocked");
  };
  return {
    rename,
    create: notMocked as unknown as SpaceApi["create"],
    info: notMocked as unknown as SpaceApi["info"],
    dismiss: notMocked as unknown as SpaceApi["dismiss"],
  };
}

type RegisteredTool = {
  handler: (args: unknown, extra: unknown) => Promise<McpToolResult>;
  inputSchema: { safeParse: (data: unknown) => { success: boolean } };
};

function registerAndGet(api: SpaceApi): {
  inputSchema: RegisteredTool["inputSchema"];
  call: (args: unknown) => Promise<McpToolResult>;
} {
  const server = new McpServer({ name: "test", version: "0.1.0" });
  registerSpaceTools(server, api, undefined);
  const tools = (server as unknown as { _registeredTools: Record<string, RegisteredTool> })
    ._registeredTools;
  const tool = tools["drive_space_rename"];
  if (!tool) throw new Error("drive_space_rename not registered");
  return { inputSchema: tool.inputSchema, call: (args) => tool.handler(args, {}) };
}

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };

describe("drive_space_rename — U1 success", () => {
  test("valid input forwards to api.rename and returns MCP success", async () => {
    const calls: SpaceRenameRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ spaceid: "s1", space_name: "new-name" });
    assertMcpSuccess(res);
    expect(calls[0]).toEqual({ spaceid: "s1", space_name: "new-name" });
    expect(res.content[0]?.text).toContain("new-name");
  });
});

describe("drive_space_rename — U2/U3 zod input validation", () => {
  test("U2: missing spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ space_name: "n" }).success).toBe(false);
  });

  test("U2: missing space_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: "s" }).success).toBe(false);
  });

  test("U3: empty space_name rejected (min length)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: "s", space_name: "" }).success).toBe(false);
  });

  test("U3: non-string spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: 42, space_name: "n" }).success).toBe(false);
  });
});

describe("drive_space_rename — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50003, "not found");
      }),
    );
    const res = await call({ spaceid: "x", space_name: "n" });
    assertMcpError(res, 50003);
  });

  test("U6: catalogued errcode gets suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ spaceid: "x", space_name: "n" });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(777777, "mystery");
      }),
    );
    const res = await call({ spaceid: "x", space_name: "n" });
    assertMcpError(res, 777777);
    expect(res.content[0]?.text).toContain("mystery");
  });
});
