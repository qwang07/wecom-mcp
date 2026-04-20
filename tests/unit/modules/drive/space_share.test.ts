import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPermissionTools } from "../../../../src/modules/drive/tools/permission-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { PermissionApi } from "../../../../src/modules/drive/api/permission";
import type {
  SpaceShareRequest,
  SpaceShareResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type Fn = (params: SpaceShareRequest) => Promise<SpaceShareResponse>;

function stubApi(spaceShare: Fn): PermissionApi {
  const notMocked = async () => {
    throw new Error("PermissionApi method not mocked");
  };
  return {
    spaceShare,
    spaceAclAdd: notMocked as unknown as PermissionApi["spaceAclAdd"],
    spaceAclDel: notMocked as unknown as PermissionApi["spaceAclDel"],
    spaceSetting: notMocked as unknown as PermissionApi["spaceSetting"],
    fileAclAdd: notMocked as unknown as PermissionApi["fileAclAdd"],
    fileAclDel: notMocked as unknown as PermissionApi["fileAclDel"],
    fileSetting: notMocked as unknown as PermissionApi["fileSetting"],
    fileShare: notMocked as unknown as PermissionApi["fileShare"],
    filePermission: notMocked as unknown as PermissionApi["filePermission"],
  };
}

type RegisteredTool = {
  handler: (args: unknown, extra: unknown) => Promise<McpToolResult>;
  inputSchema: { safeParse: (data: unknown) => { success: boolean } };
  annotations?: { readOnlyHint?: boolean };
};

function registerAndGet(api: PermissionApi): {
  inputSchema: RegisteredTool["inputSchema"];
  annotations: RegisteredTool["annotations"];
  call: (args: unknown) => Promise<McpToolResult>;
} {
  const server = new McpServer({ name: "test", version: "0.1.0" });
  registerPermissionTools(server, api);
  const tools = (server as unknown as { _registeredTools: Record<string, RegisteredTool> })
    ._registeredTools;
  const tool = tools["drive_space_share"];
  if (!tool) throw new Error("drive_space_share not registered");
  return {
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
    call: (args) => tool.handler(args, {}),
  };
}

const ok: SpaceShareResponse = {
  errcode: 0,
  errmsg: "ok",
  space_share_url: "https://wework.example/invite/s1?token=xyz",
};

describe("drive_space_share — U1 success", () => {
  test("returns space_share_url (plural URL field) and forwards spaceid", async () => {
    const calls: SpaceShareRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ spaceid: "s1" });
    assertMcpSuccess(res, (data: SpaceShareResponse) => {
      expect(data.space_share_url).toContain("/invite/s1");
    });
    expect(calls[0]).toEqual({ spaceid: "s1" });
  });
});

describe("drive_space_share — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("drive_space_share — U2/U3 zod input validation", () => {
  test("U2: missing spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: non-string spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: 1 }).success).toBe(false);
  });
});

describe("drive_space_share — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50110, "share disabled");
      }),
    );
    const res = await call({ spaceid: "s" });
    assertMcpError(res, 50110);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ spaceid: "s" });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(555, "rare");
      }),
    );
    const res = await call({ spaceid: "s" });
    assertMcpError(res, 555);
    expect(res.content[0]?.text).toContain("rare");
  });
});
