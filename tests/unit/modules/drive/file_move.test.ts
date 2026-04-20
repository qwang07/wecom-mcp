import { describe, test, expect } from "bun:test";
import { registerFileTools } from "../../../../src/modules/drive/tools/file-tools";
import { WeComApiError } from "../../../../src/errors";
import type { FileApi } from "../../../../src/modules/drive/api/file";
import type {
  FileMoveRequest,
  FileMoveResponse,
} from "../../../../src/modules/drive/api/types";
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
  return getRegisteredTool(server, "drive_file_move");
}
const stubApi = (move: FileApi["move"]) => stubFileApi({ move });

const ok: FileMoveResponse = {
  errcode: 0,
  errmsg: "ok",
  file_list: {
    item: [
      {
        fileid: "f-1",
        file_name: "moved.doc",
        spaceid: "s-1",
        fatherid: "dest-folder",
        file_size: 10,
        ctime: 1,
        mtime: 2,
        file_type: 3,
        file_status: 1,
        sha: "",
        md5: "",
      },
    ],
  },
};

const validArgs = { fatherid: "dest-folder", fileid: ["f-1"] };

describe("drive_file_move — U1 success", () => {
  test("valid input forwards fields and returns moved file_list", async () => {
    const calls: FileMoveRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call(validArgs);
    assertMcpSuccess(res, (data: FileMoveResponse) => {
      expect(data.file_list.item).toHaveLength(1);
      expect(data.file_list.item[0]?.fileid).toBe("f-1");
      expect(data.file_list.item[0]?.fatherid).toBe("dest-folder");
      // url is NOT returned by move even for WeDoc types
      expect(
        (data.file_list.item[0] as Record<string, unknown>).url,
      ).toBeUndefined();
    });
    expect(calls[0]).toEqual(validArgs);
  });

  test("replace=true is forwarded", async () => {
    const calls: FileMoveRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    await call({ ...validArgs, replace: true });
    expect(calls[0]?.replace).toBe(true);
  });
});

describe("drive_file_move — U2/U3 zod input validation", () => {
  test("U2: missing fatherid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: ["f"] }).success).toBe(false);
  });

  test("U2: missing fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fatherid: "d" }).success).toBe(false);
  });

  test("U3: fileid empty array rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fatherid: "d", fileid: [] }).success).toBe(false);
  });

  test("U3: fileid containing non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fatherid: "d", fileid: [1] }).success).toBe(false);
  });

  test("U3: replace non-boolean rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fatherid: "d", fileid: ["f"], replace: "yes" }).success,
    ).toBe(false);
  });

  test("accepts multiple fileids in array", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ fatherid: "d", fileid: ["a", "b", "c"] }).success,
    ).toBe(true);
  });
});

describe("drive_file_move — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50060, "cannot move");
      }),
    );
    const res = await call(validArgs);
    assertMcpError(res, 50060);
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
        throw new WeComApiError(999, "weird");
      }),
    );
    const res = await call(validArgs);
    assertMcpError(res, 999);
    expect(res.content[0]?.text).toContain("weird");
  });
});
