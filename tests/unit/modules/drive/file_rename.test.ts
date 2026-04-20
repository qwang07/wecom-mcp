import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerFileTools } from "../../../../src/modules/drive/tools/file-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { FileApi } from "../../../../src/modules/drive/api/file";
import type {
  FileRenameRequest,
  FileRenameResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type RenameFn = (params: FileRenameRequest) => Promise<FileRenameResponse>;

function stubApi(rename: RenameFn): FileApi {
  const notMocked = async () => {
    throw new Error("FileApi method not mocked");
  };
  return {
    rename,
    list: notMocked as unknown as FileApi["list"],
    info: notMocked as unknown as FileApi["info"],
    download: notMocked as unknown as FileApi["download"],
    create: notMocked as unknown as FileApi["create"],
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
};

function registerAndGet(api: FileApi): {
  inputSchema: RegisteredTool["inputSchema"];
  call: (args: unknown) => Promise<McpToolResult>;
} {
  const server = new McpServer({ name: "test", version: "0.1.0" });
  registerFileTools(server, api);
  const tools = (server as unknown as { _registeredTools: Record<string, RegisteredTool> })
    ._registeredTools;
  const tool = tools["drive_file_rename"];
  if (!tool) throw new Error("drive_file_rename not registered");
  return { inputSchema: tool.inputSchema, call: (args) => tool.handler(args, {}) };
}

const ok: FileRenameResponse = {
  errcode: 0,
  errmsg: "ok",
  file: {
    fileid: "f-1",
    file_name: "renamed.doc",
    spaceid: "s-1",
    fatherid: "s-1",
    file_size: 100,
    ctime: 1,
    mtime: 2,
    file_type: 3,
    file_status: 1,
    sha: "",
    md5: "",
  },
};

const validArgs = { fileid: "f-1", new_name: "renamed.doc" };

describe("drive_file_rename — U1 success", () => {
  test("returns updated file (Omit<FileItem, 'url'>)", async () => {
    const calls: FileRenameRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call(validArgs);
    assertMcpSuccess(res, (data: FileRenameResponse) => {
      expect(data.file.fileid).toBe("f-1");
      expect(data.file.file_name).toBe("renamed.doc");
      // url is NOT returned by rename even for WeDoc types
      expect((data.file as Record<string, unknown>).url).toBeUndefined();
    });
    expect(calls[0]).toEqual(validArgs);
  });
});

describe("drive_file_rename — FileRenameResponse type includes `file` field", () => {
  test("spec-canonical response object type-checks", () => {
    // Compile-time assertion: FileRenameResponse must include `file: Omit<FileItem, 'url'>`
    const resp: FileRenameResponse = ok;
    expect(resp.file.fileid).toBe("f-1");
  });
});

describe("drive_file_rename — U2/U3 zod input validation", () => {
  test("U2: missing fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ new_name: "x" }).success).toBe(false);
  });

  test("U2: missing new_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: "f" }).success).toBe(false);
  });

  test("U3: empty new_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: "f", new_name: "" }).success).toBe(false);
  });

  test("U3: new_name > 255 chars rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fileid: "f", new_name: "a".repeat(256) }).success,
    ).toBe(false);
  });

  test("U3: new_name = 255 chars accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fileid: "f", new_name: "a".repeat(255) }).success,
    ).toBe(true);
  });

  test("U3: non-string fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: 1, new_name: "x" }).success).toBe(false);
  });
});

describe("drive_file_rename — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50050, "no permission");
      }),
    );
    const res = await call(validArgs);
    assertMcpError(res, 50050);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call(validArgs);
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(888888, "odd");
      }),
    );
    const res = await call(validArgs);
    assertMcpError(res, 888888);
    expect(res.content[0]?.text).toContain("odd");
  });
});
