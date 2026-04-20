import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerSpaceTools } from "../../../../src/modules/drive/tools/space-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { SpaceApi } from "../../../../src/modules/drive/api/space";
import type {
  SpaceDismissRequest,
  WeComBaseResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type DismissFn = (params: SpaceDismissRequest) => Promise<WeComBaseResponse>;

function stubApi(dismiss: DismissFn): SpaceApi {
  const notMocked = async () => {
    throw new Error("SpaceApi method not mocked");
  };
  return {
    dismiss,
    create: notMocked as unknown as SpaceApi["create"],
    info: notMocked as unknown as SpaceApi["info"],
    rename: notMocked as unknown as SpaceApi["rename"],
  };
}

type RegisteredTool = {
  handler: (args: unknown, extra: unknown) => Promise<McpToolResult>;
  inputSchema: { safeParse: (data: unknown) => { success: boolean } };
  annotations?: { destructiveHint?: boolean };
};

function registerAndGet(api: SpaceApi): {
  inputSchema: RegisteredTool["inputSchema"];
  annotations: RegisteredTool["annotations"];
  call: (args: unknown) => Promise<McpToolResult>;
} {
  const server = new McpServer({ name: "test", version: "0.1.0" });
  registerSpaceTools(server, api, undefined);
  const tools = (server as unknown as { _registeredTools: Record<string, RegisteredTool> })
    ._registeredTools;
  const tool = tools["drive_space_dismiss"];
  if (!tool) throw new Error("drive_space_dismiss not registered");
  return {
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
    call: (args) => tool.handler(args, {}),
  };
}

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };

describe("drive_space_dismiss — U1 success", () => {
  test("valid input forwards spaceid and returns MCP success", async () => {
    const calls: SpaceDismissRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ spaceid: "s1" });
    assertMcpSuccess(res);
    expect(calls[0]).toEqual({ spaceid: "s1" });
    expect(res.content[0]?.text).toContain("s1");
  });
});

describe("drive_space_dismiss — D1 destructive annotation", () => {
  test("tool is registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.destructiveHint).toBe(true);
  });
});

describe("drive_space_dismiss — U2/U3 zod input validation", () => {
  test("U2: missing spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: non-string spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: 1 }).success).toBe(false);
  });
});

describe("drive_space_dismiss — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50004, "cannot dismiss");
      }),
    );
    const res = await call({ spaceid: "x" });
    assertMcpError(res, 50004);
  });

  test("U6: catalogued errcode gets suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ spaceid: "x" });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(666666, "nope");
      }),
    );
    const res = await call({ spaceid: "x" });
    assertMcpError(res, 666666);
    expect(res.content[0]?.text).toContain("nope");
  });
});
