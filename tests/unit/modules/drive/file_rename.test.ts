import { describe, test, expect } from "bun:test";
import { registerFileTools } from "../../../../src/modules/drive/tools/file-tools";
import { WeComApiError } from "../../../../src/errors";
import type { FileApi } from "../../../../src/modules/drive/api/file";
import type { FileRenameResponse, FileRenameRequest} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubFileApi,
  type ToolView,
} from "../../support/drive-test-helpers";

function registerAndGet(api: FileApi): ToolView {
  const server = makeServer();
  registerFileTools(server, api);
  return getRegisteredTool(server, "drive_file_rename");
}
const stubApi = (rename: FileApi["rename"]) => stubFileApi({ rename });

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
