import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerSpaceTools } from "../../../../src/modules/drive/tools/space-tools";
import { createSpaceApi } from "../../../../src/modules/drive/api/space";
import { createApiClient } from "../../../../src/api/client";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { SpaceApi } from "../../../../src/modules/drive/api/space";
import type {
  SpaceInfoRequest,
  SpaceInfoResponse,
} from "../../../../src/modules/drive/api/types";
import type { TokenManager } from "../../../../src/auth/token-manager";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import fixture from "../../../fixtures/drive/space_info.success.json";

const canonicalResponse = fixture as SpaceInfoResponse;

type InfoFn = (params: SpaceInfoRequest) => Promise<SpaceInfoResponse>;

function stubApi(info: InfoFn): SpaceApi {
  const notMocked = async () => {
    throw new Error("SpaceApi method not mocked");
  };
  return {
    info,
    create: notMocked as unknown as SpaceApi["create"],
    rename: notMocked as unknown as SpaceApi["rename"],
    dismiss: notMocked as unknown as SpaceApi["dismiss"],
  };
}

type RegisteredTool = {
  handler: (args: unknown, extra: unknown) => Promise<McpToolResult>;
  inputSchema: { safeParse: (data: unknown) => { success: boolean } };
  annotations?: { readOnlyHint?: boolean };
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
  const tool = tools["drive_space_info"];
  if (!tool) throw new Error("drive_space_info not registered");
  return {
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
    call: (args: unknown) => tool.handler(args, {}),
  };
}

describe("drive_space_info — U1 success shape", () => {
  test("valid input returns spec-canonical fixture via MCP", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ spaceid: "s-fixture-1" });
    assertMcpSuccess(res, (data: SpaceInfoResponse) => {
      expect(data.space_info.spaceid).toBe("s-fixture-1");
      expect(data.space_info.space_name).toBe("Fixture Space");
      expect(data.space_info.space_sub_type).toBe(0);
      expect(data.space_info.secure_setting.default_file_scope).toBe(1);
      expect(data.space_info.secure_setting.share_url_no_approve_default_auth).toBe(1);
      expect(data.space_info.auth_list.auth_info).toHaveLength(3);
      expect(data.space_info.auth_list.quit_userid).toEqual(["u-left-1"]);
    });
  });

  test("passes spaceid through to api.info", async () => {
    const calls: SpaceInfoRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ spaceid: "some-id" });
    expect(calls[0]?.spaceid).toBe("some-id");
  });
});

describe("drive_space_info — annotations", () => {
  test("tool is registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("drive_space_info — U2/U3 zod input validation", () => {
  test("U2: missing spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: non-string spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ spaceid: 123 }).success).toBe(false);
  });
});

describe("drive_space_info — U4/U6/U7 error handling", () => {
  test("U4: WeCom errcode non-zero surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50002, "space not found");
      }),
    );
    const res = await call({ spaceid: "x" });
    assertMcpError(res, 50002);
  });

  test("U6: catalogued errcode 40203 gets suggestion text", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ spaceid: "x" });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode surfaces raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(888888, "unfamiliar");
      }),
    );
    const res = await call({ spaceid: "x" });
    assertMcpError(res, 888888);
    expect(res.content[0]?.text).toContain("unfamiliar");
  });
});

describe("drive_space_info — endpoint", () => {
  function fakeTokenManager(): TokenManager {
    return { async getToken() { return "tok"; }, invalidate() {} };
  }

  test("api.info hits new_space_info endpoint (not legacy space_info)", async () => {
    const urls: string[] = [];
    const client = createApiClient(
      fakeTokenManager(),
      { baseUrl: "https://example.com/wedrive" },
      async (url) => {
        urls.push(url);
        return new Response(JSON.stringify(canonicalResponse), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    );
    const api = createSpaceApi(client);
    await api.info({ spaceid: "x" });
    expect(urls[0]).toContain("/new_space_info");
    expect(urls[0]).not.toMatch(/\/space_info\?/);
  });
});
