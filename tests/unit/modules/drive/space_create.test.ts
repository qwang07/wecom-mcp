import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerSpaceTools } from "../../../../src/modules/drive/tools/space-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { SpaceApi } from "../../../../src/modules/drive/api/space";
import type {
  SpaceCreateRequest,
  SpaceCreateResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type CreateFn = (params: SpaceCreateRequest) => Promise<SpaceCreateResponse>;

function stubApi(create: CreateFn): SpaceApi {
  const notMocked = async () => {
    throw new Error("SpaceApi method not mocked for this test");
  };
  return {
    create,
    info: notMocked as unknown as SpaceApi["info"],
    rename: notMocked as unknown as SpaceApi["rename"],
    dismiss: notMocked as unknown as SpaceApi["dismiss"],
  };
}

type RegisteredTool = {
  handler: (args: unknown, extra: unknown) => Promise<McpToolResult>;
  inputSchema: { safeParse: (data: unknown) => { success: boolean } };
};

function registerAndGet(
  api: SpaceApi,
  adminUserid?: string,
): { inputSchema: RegisteredTool["inputSchema"]; call: (args: unknown) => Promise<McpToolResult> } {
  const server = new McpServer({ name: "test", version: "0.1.0" });
  registerSpaceTools(server, api, adminUserid);
  const tools = (server as unknown as { _registeredTools: Record<string, RegisteredTool> })
    ._registeredTools;
  const tool = tools["drive_space_create"];
  if (!tool) throw new Error("drive_space_create not registered");
  return {
    inputSchema: tool.inputSchema,
    call: (args: unknown) => tool.handler(args, {}),
  };
}

const ok: SpaceCreateResponse = { errcode: 0, errmsg: "ok", spaceid: "S1" };

describe("drive_space_create — U1 success shape", () => {
  test("valid minimal input returns MCP success with api call", async () => {
    const calls: SpaceCreateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ space_name: "alpha" });
    assertMcpSuccess(res, (data: { spaceid: string }) => {
      expect(data.spaceid).toBe("S1");
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.space_name).toBe("alpha");
  });
});

describe("drive_space_create — admin auto-injection", () => {
  test("injects admin at type=1 auth=7 when adminUserid set and auth_info omitted", async () => {
    const calls: SpaceCreateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
      "admin-1",
    );
    await call({ space_name: "beta" });
    expect(calls[0]?.auth_info).toEqual([{ type: 1, userid: "admin-1", auth: 7 }]);
  });

  test("does NOT duplicate admin when already present in auth_info", async () => {
    const calls: SpaceCreateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
      "admin-1",
    );
    await call({
      space_name: "gamma",
      auth_info: [{ type: 1, userid: "admin-1", auth: 7 }],
    });
    const authInfo = calls[0]?.auth_info ?? [];
    const adminEntries = authInfo.filter(
      (a) => (a as { userid?: string }).userid === "admin-1",
    );
    expect(adminEntries).toHaveLength(1);
  });

  test("no injection when adminUserid is undefined", async () => {
    const calls: SpaceCreateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    await call({
      space_name: "delta",
      auth_info: [{ type: 1, userid: "u-x", auth: 1 }],
    });
    expect(calls[0]?.auth_info).toEqual([{ type: 1, userid: "u-x", auth: 1 }]);
  });

  test("merges admin into pre-existing auth_info that lacks admin", async () => {
    const calls: SpaceCreateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
      "admin-1",
    );
    await call({
      space_name: "eps",
      auth_info: [{ type: 1, userid: "other", auth: 1 }],
    });
    const authInfo = calls[0]?.auth_info ?? [];
    expect(authInfo).toHaveLength(2);
    expect(authInfo).toContainEqual({ type: 1, userid: "other", auth: 1 });
    expect(authInfo).toContainEqual({ type: 1, userid: "admin-1", auth: 7 });
  });
});

describe("drive_space_create — U2/U3 zod input validation", () => {
  test("U2: missing space_name rejected by inputSchema", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: empty space_name rejected (min length)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ space_name: "" }).success).toBe(false);
  });

  test("space_name non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ space_name: 123 }).success).toBe(false);
  });

  test("A3: auth_info entry with non-numeric auth rejected by AuthInfoSchema", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const bad = {
      space_name: "x",
      auth_info: [{ type: 1, userid: "u", auth: "seven" }],
    };
    expect(inputSchema.safeParse(bad).success).toBe(false);
  });

  test("A3: auth_info entry with type outside {1,2} rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const bad = {
      space_name: "x",
      auth_info: [{ type: 3, userid: "u", auth: 1 }],
    };
    expect(inputSchema.safeParse(bad).success).toBe(false);
  });

  test("auth_info entry with both userid and departmentid rejected (XOR)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const bad = {
      space_name: "x",
      auth_info: [{ type: 1, userid: "u", departmentid: 5, auth: 1 }],
    };
    expect(inputSchema.safeParse(bad).success).toBe(false);
  });

  test("space_sub_type=0 accepted; space_sub_type=1 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ space_name: "x", space_sub_type: 0 }).success).toBe(true);
    expect(inputSchema.safeParse({ space_name: "x", space_sub_type: 1 }).success).toBe(false);
  });

  test("top-level userid is stripped or rejected (not forwarded to API)", async () => {
    const calls: SpaceCreateRequest[] = [];
    const { call, inputSchema } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    // Either zod rejects (success:false) OR userid is stripped and never reaches api.
    const parse = inputSchema.safeParse({ space_name: "x", userid: "leak" });
    if (parse.success) {
      await call({ space_name: "x", userid: "leak" });
      expect((calls[0] as unknown as Record<string, unknown>).userid).toBeUndefined();
    } else {
      expect(parse.success).toBe(false);
    }
  });
});

describe("drive_space_create — A1/A2 auth-value subset validation", () => {
  test("A2: auth_info with allowed values 1/4/7 accepted", async () => {
    const calls: SpaceCreateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    for (const auth of [1, 4, 7] as const) {
      const res = await call({
        space_name: "x",
        auth_info: [{ type: 1, userid: "u", auth }],
      });
      assertMcpSuccess(res);
    }
    expect(calls).toHaveLength(3);
  });

  test("A1: auth_info with disallowed auth=5 rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    const res = await call({
      space_name: "x",
      auth_info: [{ type: 1, userid: "u", auth: 5 }],
    });
    assertMcpError(res);
    expect(res.content[0]?.text).toMatch(/auth/i);
  });

  test("A1: auth_info with disallowed auth=0 rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    const res = await call({
      space_name: "x",
      auth_info: [{ type: 1, userid: "u", auth: 0 }],
    });
    assertMcpError(res);
  });

  test("A1: auth=99 (outside {1,4,7}) rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    const res = await call({
      space_name: "x",
      auth_info: [{ type: 1, userid: "u", auth: 99 }],
    });
    assertMcpError(res);
  });
});

describe("drive_space_create — U4/U6/U7 error handling", () => {
  test("U4: WeCom errcode non-zero surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50001, "some error");
      }),
    );
    const res = await call({ space_name: "x" });
    assertMcpError(res, 50001);
  });

  test("U6: catalogued errcode 40203 gets suggestion text", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ space_name: "x" });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
    expect(res.content[0]?.text).toContain("userid");
  });

  test("U7: unknown errcode surfaces raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(999999, "mysterious failure");
      }),
    );
    const res = await call({ space_name: "x" });
    assertMcpError(res, 999999);
    expect(res.content[0]?.text).toContain("mysterious failure");
  });
});
