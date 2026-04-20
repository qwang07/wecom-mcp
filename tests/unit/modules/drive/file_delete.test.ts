import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerFileTools } from "../../../../src/modules/drive/tools/file-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { FileApi } from "../../../../src/modules/drive/api/file";
import type {
  FileDeleteRequest,
  WeComBaseResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type DeleteFn = (params: FileDeleteRequest) => Promise<WeComBaseResponse>;

function stubApi(del: DeleteFn): FileApi {
  const notMocked = async () => {
    throw new Error("FileApi method not mocked");
  };
  return {
    delete: del,
    list: notMocked as unknown as FileApi["list"],
    info: notMocked as unknown as FileApi["info"],
    download: notMocked as unknown as FileApi["download"],
    create: notMocked as unknown as FileApi["create"],
    rename: notMocked as unknown as FileApi["rename"],
    move: notMocked as unknown as FileApi["move"],
    upload: notMocked as unknown as FileApi["upload"],
    uploadInit: notMocked as unknown as FileApi["uploadInit"],
    uploadPart: notMocked as unknown as FileApi["uploadPart"],
  };
}

type RegisteredTool = {
  handler: (args: unknown, extra: unknown) => Promise<McpToolResult>;
  inputSchema: { safeParse: (data: unknown) => { success: boolean } };
  annotations?: { destructiveHint?: boolean };
};

function registerAndGet(api: FileApi): {
  inputSchema: RegisteredTool["inputSchema"];
  annotations: RegisteredTool["annotations"];
  call: (args: unknown) => Promise<McpToolResult>;
} {
  const server = new McpServer({ name: "test", version: "0.1.0" });
  registerFileTools(server, api);
  const tools = (server as unknown as { _registeredTools: Record<string, RegisteredTool> })
    ._registeredTools;
  const tool = tools["drive_file_delete"];
  if (!tool) throw new Error("drive_file_delete not registered");
  return {
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
    call: (args) => tool.handler(args, {}),
  };
}

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };

describe("drive_file_delete — U1 success", () => {
  test("valid input forwards fileid and returns MCP success", async () => {
    const calls: FileDeleteRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ fileid: ["f-1", "f-2"] });
    assertMcpSuccess(res);
    expect(calls[0]).toEqual({ fileid: ["f-1", "f-2"] });
    expect(res.content[0]?.text).toContain("2");
  });

  test("single file delete", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    const res = await call({ fileid: ["f-only"] });
    assertMcpSuccess(res);
  });
});

describe("drive_file_delete — D1 destructive annotation", () => {
  test("tool registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.destructiveHint).toBe(true);
  });
});

describe("drive_file_delete — U2/U3 zod input validation", () => {
  test("U2: missing fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: fileid empty array rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: [] }).success).toBe(false);
  });

  test("U3: fileid containing non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: [1] }).success).toBe(false);
  });

  test("U3: fileid non-array rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: "f" }).success).toBe(false);
  });

  test("accepts multiple fileids", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: ["a", "b", "c"] }).success).toBe(true);
  });
});

describe("drive_file_delete — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50070, "delete failed");
      }),
    );
    const res = await call({ fileid: ["x"] });
    assertMcpError(res, 50070);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ fileid: ["x"] });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(101010, "unfamiliar");
      }),
    );
    const res = await call({ fileid: ["x"] });
    assertMcpError(res, 101010);
    expect(res.content[0]?.text).toContain("unfamiliar");
  });
});
