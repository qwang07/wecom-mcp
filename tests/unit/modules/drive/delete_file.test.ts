import { describe, test, expect } from "bun:test";
import { registerFileTools } from "../../../../src/modules/drive/tools/file-tools";
import { WeComApiError } from "../../../../src/errors";
import type { FileApi } from "../../../../src/modules/drive/api/file";
import type { WeComBaseResponse, FileDeleteRequest} from "../../../../src/modules/drive/api/types";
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
  return getRegisteredTool(server, "drive_delete_file");
}
const stubApi = (del: FileApi["delete"]) => stubFileApi({ delete: del });

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };

describe("drive_delete_file — U1 success", () => {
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

describe("drive_delete_file — D1 destructive annotation", () => {
  test("tool registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.destructiveHint).toBe(true);
  });
});

describe("drive_delete_file — U2/U3 zod input validation", () => {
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

describe("drive_delete_file — U4/U6/U7 error handling", () => {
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
