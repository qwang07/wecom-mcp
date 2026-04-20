import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPermissionTools } from "../../../../src/modules/drive/tools/permission-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { PermissionApi } from "../../../../src/modules/drive/api/permission";
import type {
  SpaceAclAddRequest,
  WeComBaseResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type SpaceAclAddFn = (params: SpaceAclAddRequest) => Promise<WeComBaseResponse>;

function stubApi(spaceAclAdd: SpaceAclAddFn): PermissionApi {
  const notMocked = async () => {
    throw new Error("PermissionApi method not mocked");
  };
  return {
    spaceAclAdd,
    spaceAclDel: notMocked as unknown as PermissionApi["spaceAclDel"],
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
};

function registerAndGet(api: PermissionApi): {
  inputSchema: RegisteredTool["inputSchema"];
  call: (args: unknown) => Promise<McpToolResult>;
} {
  const server = new McpServer({ name: "test", version: "0.1.0" });
  registerPermissionTools(server, api);
  const tools = (server as unknown as { _registeredTools: Record<string, RegisteredTool> })
    ._registeredTools;
  const tool = tools["drive_space_acl_add"];
  if (!tool) throw new Error("drive_space_acl_add not registered");
  return { inputSchema: tool.inputSchema, call: (args) => tool.handler(args, {}) };
}

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };

const userAuth1 = { type: 1, userid: "u-1", auth: 1 };
const userAdmin = { type: 1, userid: "u-admin", auth: 7 };
const deptAuth1 = { type: 2, departmentid: 10, auth: 1 };

describe("drive_space_acl_add — U1 success", () => {
  test("valid input forwards spaceid + auth_info to api.spaceAclAdd", async () => {
    const calls: SpaceAclAddRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ spaceid: "s1", auth_info: [userAuth1] });
    assertMcpSuccess(res);
    expect(calls[0]?.spaceid).toBe("s1");
    expect(calls[0]?.auth_info).toHaveLength(1);
  });

  test("multiple entries accepted", async () => {
    const calls: SpaceAclAddRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    await call({ spaceid: "s1", auth_info: [userAuth1, userAdmin, deptAuth1] });
    expect(calls[0]?.auth_info).toHaveLength(3);
  });
});

describe("drive_space_acl_add — U2/U3 zod input validation", () => {
  test("U2: missing spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ auth_info: [userAuth1] }).success).toBe(false);
  });

  test("U2: missing auth_info rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: "s1" }).success).toBe(false);
  });

  test("U3: empty auth_info rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: "s1", auth_info: [] }).success).toBe(false);
  });
});

describe("drive_space_acl_add — X1-X4 XOR between userid and departmentid (per-entry)", () => {
  test("X1: both userid and departmentid set on same entry → rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const bad = {
      spaceid: "s1",
      auth_info: [{ type: 1, userid: "u", departmentid: 1, auth: 1 }],
    };
    expect(inputSchema.safeParse(bad).success).toBe(false);
  });

  test("X2: neither userid nor departmentid set → rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const bad = { spaceid: "s1", auth_info: [{ type: 1, auth: 1 }] };
    expect(inputSchema.safeParse(bad).success).toBe(false);
  });

  test("X3: only userid → accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ spaceid: "s1", auth_info: [userAuth1] }).success,
    ).toBe(true);
  });

  test("X4: only departmentid → accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ spaceid: "s1", auth_info: [deptAuth1] }).success,
    ).toBe(true);
  });
});

describe("drive_space_acl_add — A1-A3 auth value subset {1, 7}", () => {
  test("A2: auth=1 accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    const res = await call({ spaceid: "s1", auth_info: [{ type: 1, userid: "u", auth: 1 }] });
    assertMcpSuccess(res);
  });

  test("A2: auth=7 accepted (user entry)", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    const res = await call({ spaceid: "s1", auth_info: [{ type: 1, userid: "u", auth: 7 }] });
    assertMcpSuccess(res);
  });

  test("A1: auth=4 (preview) REJECTED — not grantable via ACL", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    const res = await call({ spaceid: "s1", auth_info: [{ type: 1, userid: "u", auth: 4 }] });
    assertMcpError(res);
    expect(res.content[0]?.text).toMatch(/auth/i);
  });

  test("A1: auth=0 rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    const res = await call({ spaceid: "s1", auth_info: [{ type: 1, userid: "u", auth: 0 }] });
    assertMcpError(res);
  });

  test("A1: auth=99 rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    const res = await call({ spaceid: "s1", auth_info: [{ type: 1, userid: "u", auth: 99 }] });
    assertMcpError(res);
  });

  test("A3: auth non-numeric rejected at zod", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const bad = {
      spaceid: "s1",
      auth_info: [{ type: 1, userid: "u", auth: "seven" }],
    };
    expect(inputSchema.safeParse(bad).success).toBe(false);
  });
});

describe("drive_space_acl_add — department cannot have auth=7", () => {
  test("REJECTS type=2 (department) with auth=7 (admin)", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    const res = await call({
      spaceid: "s1",
      auth_info: [{ type: 2, departmentid: 10, auth: 7 }],
    });
    assertMcpError(res);
    expect(res.content[0]?.text).toMatch(/admin|department|auth/i);
  });

  test("type=2 + auth=1 accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    const res = await call({
      spaceid: "s1",
      auth_info: [{ type: 2, departmentid: 10, auth: 1 }],
    });
    assertMcpSuccess(res);
  });
});

describe("drive_space_acl_add — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50080, "admin cap reached");
      }),
    );
    const res = await call({ spaceid: "s1", auth_info: [userAuth1] });
    assertMcpError(res, 50080);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ spaceid: "s1", auth_info: [userAuth1] });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(777, "strange");
      }),
    );
    const res = await call({ spaceid: "s1", auth_info: [userAuth1] });
    assertMcpError(res, 777);
    expect(res.content[0]?.text).toContain("strange");
  });
});
