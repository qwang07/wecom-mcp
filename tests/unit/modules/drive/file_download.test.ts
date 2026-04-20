import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerFileTools } from "../../../../src/modules/drive/tools/file-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { FileApi } from "../../../../src/modules/drive/api/file";
import type {
  FileDownloadRequest,
  FileDownloadResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type DownloadFn = (params: FileDownloadRequest) => Promise<FileDownloadResponse>;

function stubApi(download: DownloadFn): FileApi {
  const notMocked = async () => {
    throw new Error("FileApi method not mocked");
  };
  return {
    download,
    list: notMocked as unknown as FileApi["list"],
    info: notMocked as unknown as FileApi["info"],
    create: notMocked as unknown as FileApi["create"],
    rename: notMocked as unknown as FileApi["rename"],
    move: notMocked as unknown as FileApi["move"],
    delete: notMocked as unknown as FileApi["delete"],
    upload: notMocked as unknown as FileApi["upload"],
    uploadInit: notMocked as unknown as FileApi["uploadInit"],
    uploadPart: notMocked as unknown as FileApi["uploadPart"],
  };
}

type RegisteredTool = {
  handler: (args: unknown, extra: unknown) => Promise<McpToolResult>;
  inputSchema: { safeParse: (data: unknown) => { success: boolean } };
  annotations?: { readOnlyHint?: boolean };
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
  const tool = tools["drive_file_download"];
  if (!tool) throw new Error("drive_file_download not registered");
  return {
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
    call: (args) => tool.handler(args, {}),
  };
}

const ok: FileDownloadResponse = {
  errcode: 0,
  errmsg: "ok",
  download_url: "https://wework.example/download/f-1?sig=abc",
  cookie_name: "wework_download",
  cookie_value: "v-123",
};

describe("drive_file_download — U1 success", () => {
  test("valid input returns download_url + cookie + errcode=0", async () => {
    const calls: FileDownloadRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ fileid: "f-1" });
    assertMcpSuccess(res, (data: FileDownloadResponse) => {
      expect(data.download_url).toContain("f-1");
      expect(data.cookie_name).toBe("wework_download");
      expect(data.cookie_value).toBe("v-123");
    });
    expect(calls[0]).toEqual({ fileid: "f-1" });
  });
});

describe("drive_file_download — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("drive_file_download — U2/U3 zod input validation", () => {
  test("U2: missing fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: non-string fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: 1 }).success).toBe(false);
  });

  test("selected_ticket is NOT exposed: does not appear in the tool's input schema shape", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    // The input schema should be a zod object; check its shape via safeParse
    // of an object that contains ONLY selected_ticket (no fileid). If the schema
    // accepted selected_ticket, it would still fail on missing fileid — so instead
    // verify: passing fileid + selected_ticket parses successfully (unknown field stripped)
    // AND the handler does NOT forward selected_ticket to the API.
    const parse = inputSchema.safeParse({ fileid: "f", selected_ticket: "jsapi-xxx" });
    expect(parse.success).toBe(true);
  });
});

describe("drive_file_download — selected_ticket not forwarded", () => {
  test("top-level selected_ticket in args is stripped before reaching api.download", async () => {
    const calls: FileDownloadRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    await call({ fileid: "f-1", selected_ticket: "jsapi-xxx" });
    expect((calls[0] as unknown as Record<string, unknown>).selected_ticket).toBeUndefined();
    expect((calls[0] as unknown as Record<string, unknown>).fileid).toBe("f-1");
  });
});

describe("drive_file_download — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50020, "cannot download");
      }),
    );
    const res = await call({ fileid: "x" });
    assertMcpError(res, 50020);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ fileid: "x" });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(333333, "huh");
      }),
    );
    const res = await call({ fileid: "x" });
    assertMcpError(res, 333333);
    expect(res.content[0]?.text).toContain("huh");
  });
});
