import { afterEach, beforeEach, describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPermissionTools } from "../../../../src/modules/drive/tools/permission-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { PermissionApi } from "../../../../src/modules/drive/api/permission";
import type {
  FileAclAddRequest,
  WeComBaseResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type Fn = (params: FileAclAddRequest) => Promise<WeComBaseResponse>;

function stubApi(fileAclAdd: Fn): PermissionApi {
  const notMocked = async () => {
    throw new Error("PermissionApi method not mocked");
  };
  return {
    fileAclAdd,
    spaceAclAdd: notMocked as unknown as PermissionApi["spaceAclAdd"],
    spaceAclDel: notMocked as unknown as PermissionApi["spaceAclDel"],
    spaceSetting: notMocked as unknown as PermissionApi["spaceSetting"],
    spaceShare: notMocked as unknown as PermissionApi["spaceShare"],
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
  const tool = tools["drive_file_acl_add"];
  if (!tool) throw new Error("drive_file_acl_add not registered");
  return { inputSchema: tool.inputSchema, call: (args) => tool.handler(args, {}) };
}

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };

const validEntry = { type: 1, userid: "u-1", auth: 1 };

// Capture console.warn for deprecation assertions
let warnings: string[];
const origWarn = console.warn;
beforeEach(() => {
  warnings = [];
  console.warn = (msg: unknown) => {
    warnings.push(typeof msg === "string" ? msg : String(msg));
  };
});
afterEach(() => {
  console.warn = origWarn;
});

describe("drive_file_acl_add — U1 success", () => {
  test("valid input forwards fileid + auth_info", async () => {
    const calls: FileAclAddRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ fileid: "f-1", auth_info: [validEntry] });
    assertMcpSuccess(res);
    expect(calls[0]?.fileid).toBe("f-1");
    expect(calls[0]?.auth_info).toHaveLength(1);
  });
});

describe("drive_file_acl_add — A1-A3 auth value subset (only {1})", () => {
  test("A2: auth=1 accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    const res = await call({ fileid: "f", auth_info: [{ type: 1, userid: "u", auth: 1 }] });
    assertMcpSuccess(res);
  });

  test("A1: auth=4 rejected at zod (literal(1))", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fileid: "f", auth_info: [{ type: 1, userid: "u", auth: 4 }] })
        .success,
    ).toBe(false);
  });

  test("A1: auth=7 rejected at zod (literal(1))", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fileid: "f", auth_info: [{ type: 1, userid: "u", auth: 7 }] })
        .success,
    ).toBe(false);
  });

  test("A3: auth non-numeric rejected at zod", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fileid: "f", auth_info: [{ type: 1, userid: "u", auth: "one" }] })
        .success,
    ).toBe(false);
  });
});

describe("drive_file_acl_add — userid required unconditionally", () => {
  test("missing userid rejected (even when departmentid provided)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        fileid: "f",
        auth_info: [{ type: 2, departmentid: 10, auth: 1 }],
      }).success,
    ).toBe(false);
  });

  test("empty userid rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        fileid: "f",
        auth_info: [{ type: 1, userid: "", auth: 1 }],
      }).success,
    ).toBe(false);
  });

  test("type=2 + userid + departmentid all accepted (transition state)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        fileid: "f",
        auth_info: [{ type: 2, userid: "u", departmentid: 10, auth: 1 }],
      }).success,
    ).toBe(true);
  });
});

describe("drive_file_acl_add — U2/U3 zod validation", () => {
  test("U2: missing fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ auth_info: [validEntry] }).success).toBe(false);
  });

  test("U2: missing auth_info rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: "f" }).success).toBe(false);
  });

  test("U3: empty auth_info rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: "f", auth_info: [] }).success).toBe(false);
  });

  test("U3: type outside {1,2} rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        fileid: "f",
        auth_info: [{ type: 3, userid: "u", auth: 1 }],
      }).success,
    ).toBe(false);
  });
});

describe("drive_file_acl_add — deprecation warning", () => {
  test("console.warn fires for each entry (type/departmentid deprecated)", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    await call({ fileid: "f", auth_info: [validEntry, { ...validEntry, userid: "u-2" }] });
    expect(warnings.length).toBeGreaterThanOrEqual(2);
    for (const msg of warnings) {
      expect(msg).toContain("deprecated");
      // hint should mention type and/or departmentid
      expect(msg.toLowerCase()).toMatch(/type|departmentid|userid/);
    }
  });

  test("warning mentions userid-only transition direction", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    await call({ fileid: "f", auth_info: [validEntry] });
    expect(warnings.length).toBeGreaterThanOrEqual(1);
    const combined = warnings.join(" ");
    expect(combined.toLowerCase()).toMatch(/userid/);
  });
});

describe("drive_file_acl_add — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50120, "file acl failed");
      }),
    );
    const res = await call({ fileid: "f", auth_info: [validEntry] });
    assertMcpError(res, 50120);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ fileid: "f", auth_info: [validEntry] });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(404, "missing");
      }),
    );
    const res = await call({ fileid: "f", auth_info: [validEntry] });
    assertMcpError(res, 404);
    expect(res.content[0]?.text).toContain("missing");
  });
});
