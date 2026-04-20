import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPermissionTools } from "../../../../src/modules/drive/tools/permission-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { PermissionApi } from "../../../../src/modules/drive/api/permission";
import type {
  FileSettingRequest,
  WeComBaseResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type Fn = (params: FileSettingRequest) => Promise<WeComBaseResponse>;

function stubApi(fileSetting: Fn): PermissionApi {
  const notMocked = async () => {
    throw new Error("PermissionApi method not mocked");
  };
  return {
    fileSetting,
    spaceAclAdd: notMocked as unknown as PermissionApi["spaceAclAdd"],
    spaceAclDel: notMocked as unknown as PermissionApi["spaceAclDel"],
    spaceSetting: notMocked as unknown as PermissionApi["spaceSetting"],
    spaceShare: notMocked as unknown as PermissionApi["spaceShare"],
    fileAclAdd: notMocked as unknown as PermissionApi["fileAclAdd"],
    fileAclDel: notMocked as unknown as PermissionApi["fileAclDel"],
    fileShare: notMocked as unknown as PermissionApi["fileShare"],
    filePermission: notMocked as unknown as PermissionApi["filePermission"],
  };
}

type RegisteredTool = {
  handler: (args: unknown, extra: unknown) => Promise<McpToolResult>;
  inputSchema: { safeParse: (data: unknown) => { success: boolean } };
};

function registerAndGet(api: PermissionApi): {
  inputSchema: RegisteredTool["inputSchema"];
  call: (args: unknown) => Promise<McpToolResult>;
} {
  const server = new McpServer({ name: "test", version: "0.1.0" });
  registerPermissionTools(server, api);
  const tools = (server as unknown as { _registeredTools: Record<string, RegisteredTool> })
    ._registeredTools;
  const tool = tools["drive_file_setting"];
  if (!tool) throw new Error("drive_file_setting not registered");
  return { inputSchema: tool.inputSchema, call: (args) => tool.handler(args, {}) };
}

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };

describe("drive_file_setting — U1 success", () => {
  test("valid input forwards fields", async () => {
    const calls: FileSettingRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ fileid: "f-1", auth_scope: 2, auth: 1 });
    assertMcpSuccess(res);
    expect(calls[0]).toEqual({ fileid: "f-1", auth_scope: 2, auth: 1 });
  });

  test("auth is optional — omitted retains prior value", async () => {
    const calls: FileSettingRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    await call({ fileid: "f-1", auth_scope: 3 });
    expect(calls[0]?.auth_scope).toBe(3);
    expect(calls[0]?.auth).toBeUndefined();
  });
});

describe("drive_file_setting — auth_scope enum {1..5}", () => {
  test("accepts 1..5", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    for (const v of [1, 2, 3, 4, 5]) {
      expect(inputSchema.safeParse({ fileid: "f", auth_scope: v }).success).toBe(true);
    }
  });

  test("rejects 0 and 6", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: "f", auth_scope: 0 }).success).toBe(false);
    expect(inputSchema.safeParse({ fileid: "f", auth_scope: 6 }).success).toBe(false);
  });
});

describe("drive_file_setting — auth enum {1,4} only", () => {
  test("A2: auth=1 accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fileid: "f", auth_scope: 1, auth: 1 }).success,
    ).toBe(true);
  });

  test("A2: auth=4 accepted (preview — Pro-only for regular files)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fileid: "f", auth_scope: 1, auth: 4 }).success,
    ).toBe(true);
  });

  test("A1: auth=7 REJECTED (admin not a file-level concept)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fileid: "f", auth_scope: 1, auth: 7 }).success,
    ).toBe(false);
  });

  test("A1: auth=2 rejected (not in {1,4})", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fileid: "f", auth_scope: 1, auth: 2 }).success,
    ).toBe(false);
  });

  test("A1: auth=0 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fileid: "f", auth_scope: 1, auth: 0 }).success,
    ).toBe(false);
  });

  test("A3: auth non-numeric rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fileid: "f", auth_scope: 1, auth: "preview" }).success,
    ).toBe(false);
  });
});

describe("drive_file_setting — U2/U3 zod validation", () => {
  test("U2: missing fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ auth_scope: 1 }).success).toBe(false);
  });

  test("U2: missing auth_scope rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: "f" }).success).toBe(false);
  });

  test("U3: non-string fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: 1, auth_scope: 1 }).success).toBe(false);
  });
});

describe("drive_file_setting — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50140, "cannot set");
      }),
    );
    const res = await call({ fileid: "f", auth_scope: 1 });
    assertMcpError(res, 50140);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ fileid: "f", auth_scope: 1 });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(321, "rare");
      }),
    );
    const res = await call({ fileid: "f", auth_scope: 1 });
    assertMcpError(res, 321);
    expect(res.content[0]?.text).toContain("rare");
  });
});
