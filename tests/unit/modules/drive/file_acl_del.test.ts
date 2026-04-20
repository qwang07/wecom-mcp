import { afterEach, beforeEach, describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPermissionTools } from "../../../../src/modules/drive/tools/permission-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { PermissionApi } from "../../../../src/modules/drive/api/permission";
import type {
  FileAclDelRequest,
  WeComBaseResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type Fn = (params: FileAclDelRequest) => Promise<WeComBaseResponse>;

function stubApi(fileAclDel: Fn): PermissionApi {
  const notMocked = async () => {
    throw new Error("PermissionApi method not mocked");
  };
  return {
    fileAclDel,
    spaceAclAdd: notMocked as unknown as PermissionApi["spaceAclAdd"],
    spaceAclDel: notMocked as unknown as PermissionApi["spaceAclDel"],
    spaceSetting: notMocked as unknown as PermissionApi["spaceSetting"],
    spaceShare: notMocked as unknown as PermissionApi["spaceShare"],
    fileAclAdd: notMocked as unknown as PermissionApi["fileAclAdd"],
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
  const tool = tools["drive_file_acl_del"];
  if (!tool) throw new Error("drive_file_acl_del not registered");
  return {
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
    call: (args) => tool.handler(args, {}),
  };
}

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };
const validEntry = { type: 1 as const, userid: "u-1" };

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

describe("drive_file_acl_del — U1 success", () => {
  test("forwards fileid + auth_info entries (no auth field)", async () => {
    const calls: FileAclDelRequest[] = [];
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
    const entry = calls[0]?.auth_info?.[0] as Record<string, unknown> | undefined;
    expect(entry?.auth).toBeUndefined();
  });
});

describe("drive_file_acl_del — D1 destructive annotation", () => {
  test("registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.destructiveHint).toBe(true);
  });
});

describe("drive_file_acl_del — userid required unconditionally", () => {
  test("missing userid rejected (even when departmentid provided)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        fileid: "f",
        auth_info: [{ type: 2, departmentid: 10 }],
      }).success,
    ).toBe(false);
  });

  test("empty userid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        fileid: "f",
        auth_info: [{ type: 1, userid: "" }],
      }).success,
    ).toBe(false);
  });
});

describe("drive_file_acl_del — U2/U3 zod validation", () => {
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
        auth_info: [{ type: 3, userid: "u" }],
      }).success,
    ).toBe(false);
  });

  test("entry with `auth` field is stripped (not forwarded to API)", async () => {
    const calls: FileAclDelRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    await call({
      fileid: "f",
      auth_info: [{ ...validEntry, auth: 1 } as unknown as { type: 1; userid: string }],
    });
    const entry = calls[0]?.auth_info?.[0] as Record<string, unknown> | undefined;
    expect(entry?.auth).toBeUndefined();
  });
});

describe("drive_file_acl_del — deprecation warning", () => {
  test("console.warn fires per entry with userid-only transition hint", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    await call({ fileid: "f", auth_info: [validEntry, { type: 2, userid: "u-2", departmentid: 5 }] });
    expect(warnings.length).toBeGreaterThanOrEqual(2);
    const combined = warnings.join(" ").toLowerCase();
    expect(combined).toContain("deprecated");
    expect(combined).toContain("userid");
  });
});

describe("drive_file_acl_del — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50130, "cannot delete");
      }),
    );
    const res = await call({ fileid: "f", auth_info: [validEntry] });
    assertMcpError(res, 50130);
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
        throw new WeComApiError(909, "odd");
      }),
    );
    const res = await call({ fileid: "f", auth_info: [validEntry] });
    assertMcpError(res, 909);
    expect(res.content[0]?.text).toContain("odd");
  });
});
