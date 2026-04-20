import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerFileTools } from "../../../../src/modules/drive/tools/file-tools";
import { WeComApiError, type McpToolResult } from "../../../../src/errors";
import type { FileApi } from "../../../../src/modules/drive/api/file";
import type {
  FileListRequest,
  FileListResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";

type ListFn = (params: FileListRequest) => Promise<FileListResponse>;

function stubApi(list: ListFn): FileApi {
  const notMocked = async () => {
    throw new Error("FileApi method not mocked");
  };
  return {
    list,
    info: notMocked as unknown as FileApi["info"],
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
  const tool = tools["drive_file_list"];
  if (!tool) throw new Error("drive_file_list not registered");
  return {
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
    call: (args) => tool.handler(args, {}),
  };
}

const page1: FileListResponse = {
  errcode: 0,
  errmsg: "ok",
  has_more: true,
  next_start: 50,
  file_list: {
    item: [
      {
        fileid: "f1",
        file_name: "one",
        spaceid: "s1",
        fatherid: "s1",
        file_size: 100,
        ctime: 1,
        mtime: 2,
        file_type: 2,
        file_status: 1,
        sha: "",
        md5: "",
      } as unknown as FileListResponse["file_list"]["item"][number],
    ],
  },
};

const page2: FileListResponse = {
  ...page1,
  has_more: false,
  next_start: 0,
};

const validArgs = { spaceid: "s1", fatherid: "s1", sort_type: 1, start: 0, limit: 50 };

describe("drive_file_list — U1 success", () => {
  test("valid input forwards all fields and returns MCP success", async () => {
    const calls: FileListRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return page1;
      }),
    );
    const res = await call(validArgs);
    assertMcpSuccess(res, (data: FileListResponse) => {
      expect(data.has_more).toBe(true);
      expect(data.next_start).toBe(50);
      expect(data.file_list.item).toHaveLength(1);
    });
    expect(calls[0]).toEqual(validArgs);
  });
});

describe("drive_file_list — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => page1));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("drive_file_list — U2/U3 zod input validation (required fields)", () => {
  test("U2: missing spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => page1));
    const { spaceid: _, ...rest } = validArgs;
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U2: missing fatherid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => page1));
    const { fatherid: _, ...rest } = validArgs;
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U2: missing sort_type rejected (required per spec)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => page1));
    const { sort_type: _, ...rest } = validArgs;
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U2: missing start rejected (required per spec)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => page1));
    const { start: _, ...rest } = validArgs;
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U2: missing limit rejected (required per spec)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => page1));
    const { limit: _, ...rest } = validArgs;
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U3: sort_type outside 1..6 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => page1));
    expect(inputSchema.safeParse({ ...validArgs, sort_type: 0 }).success).toBe(false);
    expect(inputSchema.safeParse({ ...validArgs, sort_type: 7 }).success).toBe(false);
  });

  test("U3: sort_type accepts 1..6", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => page1));
    for (const v of [1, 2, 3, 4, 5, 6]) {
      expect(inputSchema.safeParse({ ...validArgs, sort_type: v }).success).toBe(true);
    }
  });

  test("U3: limit > 1000 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => page1));
    expect(inputSchema.safeParse({ ...validArgs, limit: 1001 }).success).toBe(false);
  });

  test("U3: limit = 1000 accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => page1));
    expect(inputSchema.safeParse({ ...validArgs, limit: 1000 }).success).toBe(true);
  });

  test("U3: limit < 1 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => page1));
    expect(inputSchema.safeParse({ ...validArgs, limit: 0 }).success).toBe(false);
  });

  test("U3: start negative rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => page1));
    expect(inputSchema.safeParse({ ...validArgs, start: -1 }).success).toBe(false);
  });
});

describe("drive_file_list — G1/G2/G3 pagination", () => {
  test("G1: first page returns has_more=true with next_start cursor", async () => {
    const { call } = registerAndGet(stubApi(async () => page1));
    const res = await call(validArgs);
    assertMcpSuccess(res, (data: FileListResponse) => {
      expect(data.has_more).toBe(true);
      expect(data.next_start).toBeGreaterThan(0);
    });
  });

  test("G2: follow-up call with cursor as start returns next page", async () => {
    const calls: FileListRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return p.start === 0 ? page1 : page2;
      }),
    );
    await call(validArgs);
    const res = await call({ ...validArgs, start: 50 });
    assertMcpSuccess(res, (data: FileListResponse) => {
      expect(data.has_more).toBe(false);
    });
    expect(calls[1]?.start).toBe(50);
  });

  test("G3: exhausted state returns has_more=false", async () => {
    const { call } = registerAndGet(stubApi(async () => page2));
    const res = await call({ ...validArgs, start: 50 });
    assertMcpSuccess(res, (data: FileListResponse) => {
      expect(data.has_more).toBe(false);
    });
  });
});

describe("drive_file_list — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50100, "bad folder");
      }),
    );
    const res = await call(validArgs);
    assertMcpError(res, 50100);
  });

  test("U6: catalogued errcode 40203 includes Suggestion", async () => {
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
        throw new WeComApiError(555555, "strange");
      }),
    );
    const res = await call(validArgs);
    assertMcpError(res, 555555);
    expect(res.content[0]?.text).toContain("strange");
  });
});

describe("drive_file_list — userid stripping", () => {
  test("top-level userid is not forwarded to API", async () => {
    const calls: FileListRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return page1;
      }),
    );
    await call({ ...validArgs, userid: "admin-1" });
    expect((calls[0] as unknown as Record<string, unknown>).userid).toBeUndefined();
  });
});
