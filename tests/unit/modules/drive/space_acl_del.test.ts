import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPermissionTools } from "../../../../src/modules/drive/tools/permission-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { PermissionApi } from "../../../../src/modules/drive/api/permission";
import type {
  SpaceAclDelRequest,
  WeComBaseResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type Fn = (params: SpaceAclDelRequest) => Promise<WeComBaseResponse>;

function stubApi(spaceAclDel: Fn): PermissionApi {
  const notMocked = async () => {
    throw new Error("PermissionApi method not mocked");
  };
  return {
    spaceAclDel,
    spaceAclAdd: notMocked as unknown as PermissionApi["spaceAclAdd"],
    spaceSetting: notMocked as unknown as PermissionApi["spaceSetting"],
    spaceShare: notMocked as unknown as PermissionApi["spaceShare"],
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
  annotations?: { destructiveHint?: boolean };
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
  const tool = tools["drive_space_acl_del"];
  if (!tool) throw new Error("drive_space_acl_del not registered");
  return {
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
    call: (args) => tool.handler(args, {}),
  };
}

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };

describe("drive_space_acl_del — U1 success", () => {
  test("valid input forwards spaceid + auth_info entries", async () => {
    const calls: SpaceAclDelRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({
      spaceid: "s1",
      auth_info: [{ type: 1, userid: "u-1" }],
    });
    assertMcpSuccess(res);
    expect(calls[0]?.spaceid).toBe("s1");
    expect(calls[0]?.auth_info).toHaveLength(1);
  });
});

describe("drive_space_acl_del — D1 destructive annotation", () => {
  test("tool registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.destructiveHint).toBe(true);
  });
});

describe("drive_space_acl_del — auth_info entries are SpaceAclDelEntry (no auth field)", () => {
  test("entries without `auth` accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        spaceid: "s1",
        auth_info: [{ type: 1, userid: "u" }],
      }).success,
    ).toBe(true);
  });

  test("`auth` field never reaches the API handler (stripped or rejected)", async () => {
    const calls: SpaceAclDelRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    await call({
      spaceid: "s1",
      auth_info: [{ type: 1, userid: "u", auth: 7 }],
    });
    // Removal is total — the auth level is NOT meaningful. Whether zod strips
    // unknown or rejects, the forwarded payload must not carry `auth`.
    const forwarded = calls[0]?.auth_info?.[0] as Record<string, unknown> | undefined;
    expect(forwarded?.auth).toBeUndefined();
  });
});

describe("drive_space_acl_del — U2/U3 zod input validation", () => {
  test("U2: missing spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ auth_info: [{ type: 1, userid: "u" }] }).success,
    ).toBe(false);
  });

  test("U2: missing auth_info rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: "s1" }).success).toBe(false);
  });

  test("U3: empty auth_info rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ spaceid: "s1", auth_info: [] }).success,
    ).toBe(false);
  });
});

describe("drive_space_acl_del — X1-X4 XOR between userid and departmentid", () => {
  test("X1: both userid and departmentid → rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        spaceid: "s1",
        auth_info: [{ type: 1, userid: "u", departmentid: 1 }],
      }).success,
    ).toBe(false);
  });

  test("X2: neither userid nor departmentid → rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        spaceid: "s1",
        auth_info: [{ type: 1 }],
      }).success,
    ).toBe(false);
  });

  test("X3: only userid → accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        spaceid: "s1",
        auth_info: [{ type: 1, userid: "u" }],
      }).success,
    ).toBe(true);
  });

  test("X4: only departmentid → accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        spaceid: "s1",
        auth_info: [{ type: 2, departmentid: 10 }],
      }).success,
    ).toBe(true);
  });
});

describe("drive_space_acl_del — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50090, "no such member");
      }),
    );
    const res = await call({ spaceid: "s1", auth_info: [{ type: 1, userid: "u" }] });
    assertMcpError(res, 50090);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ spaceid: "s1", auth_info: [{ type: 1, userid: "u" }] });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(606, "peculiar");
      }),
    );
    const res = await call({ spaceid: "s1", auth_info: [{ type: 1, userid: "u" }] });
    assertMcpError(res, 606);
    expect(res.content[0]?.text).toContain("peculiar");
  });
});
