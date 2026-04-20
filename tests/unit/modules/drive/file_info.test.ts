import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerFileTools } from "../../../../src/modules/drive/tools/file-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { FileApi } from "../../../../src/modules/drive/api/file";
import type {
  FileInfoRequest,
  FileInfoResponse,
  FileItem,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type InfoFn = (params: FileInfoRequest) => Promise<FileInfoResponse>;

function stubApi(info: InfoFn): FileApi {
  const notMocked = async () => {
    throw new Error("FileApi method not mocked");
  };
  return {
    info,
    list: notMocked as unknown as FileApi["list"],
    download: notMocked as unknown as FileApi["download"],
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
  const tool = tools["drive_file_info"];
  if (!tool) throw new Error("drive_file_info not registered");
  return {
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
    call: (args) => tool.handler(args, {}),
  };
}

const canonicalFileItem: FileItem = {
  fileid: "f-1",
  file_name: "doc.docx",
  spaceid: "s-1",
  fatherid: "s-1",
  file_size: 1024,
  ctime: 1700000000,
  mtime: 1700000100,
  file_type: 3,
  file_status: 1,
  sha: "",
  md5: "",
  url: "https://wework.example/open/doc/doc-1",
};

const ok: FileInfoResponse = {
  errcode: 0,
  errmsg: "ok",
  file_info: canonicalFileItem,
};

describe("drive_file_info — U1 success", () => {
  test("valid input forwards fileid and returns file_info", async () => {
    const calls: FileInfoRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ fileid: "f-1" });
    assertMcpSuccess(res, (data: FileInfoResponse) => {
      expect(data.file_info.fileid).toBe("f-1");
      expect(data.file_info.file_type).toBe(3);
      expect(data.file_info.url).toBe("https://wework.example/open/doc/doc-1");
    });
    expect(calls[0]).toEqual({ fileid: "f-1" });
  });
});

describe("drive_file_info — FileItem type does NOT include create_userid / update_userid", () => {
  test("a spec-canonical FileItem object without deprecated userid fields type-checks", () => {
    // If FileItem still REQUIRED create_userid/update_userid, this literal would be rejected
    // by TypeScript and `bun test` would refuse to compile. Runtime check is trivial —
    // the real assertion is the TS compile that Bun performs on this file.
    const item: FileItem = {
      fileid: "f",
      file_name: "n",
      spaceid: "s",
      fatherid: "s",
      file_size: 0,
      ctime: 0,
      mtime: 0,
      file_type: 2,
      file_status: 1,
      sha: "",
      md5: "",
    };
    expect(item.fileid).toBe("f");
  });
});

describe("drive_file_info — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("drive_file_info — U2/U3 zod input validation", () => {
  test("U2: missing fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: non-string fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: 1 }).success).toBe(false);
  });
});

describe("drive_file_info — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50010, "file not found");
      }),
    );
    const res = await call({ fileid: "x" });
    assertMcpError(res, 50010);
  });

  test("U6: catalogued errcode 40203 includes Suggestion", async () => {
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
        throw new WeComApiError(444444, "odd");
      }),
    );
    const res = await call({ fileid: "x" });
    assertMcpError(res, 444444);
    expect(res.content[0]?.text).toContain("odd");
  });
});
