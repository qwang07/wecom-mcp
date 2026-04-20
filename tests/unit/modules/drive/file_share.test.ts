import { describe, test, expect } from "bun:test";
import { registerPermissionTools } from "../../../../src/modules/drive/tools/permission-tools";
import { WeComApiError } from "../../../../src/errors";
import type { PermissionApi } from "../../../../src/modules/drive/api/permission";
import type { FileShareResponse, FileShareRequest} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubPermissionApi,
  type ToolView,
} from "../../support/drive-test-helpers";

function registerAndGet(api: PermissionApi): ToolView {
  const server = makeServer();
  registerPermissionTools(server, api);
  return getRegisteredTool(server, "drive_file_share");
}
const stubApi = (fileShare: PermissionApi["fileShare"]) =>
  stubPermissionApi({ fileShare });

const ok: FileShareResponse = {
  errcode: 0,
  errmsg: "ok",
  share_url: "https://wework.example/file/share/f-1?sig=abc",
};

describe("drive_file_share — U1 success", () => {
  test("returns share_url (singular, no space_ prefix)", async () => {
    const calls: FileShareRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ fileid: "f-1" });
    assertMcpSuccess(res, (data: FileShareResponse) => {
      expect(data.share_url).toContain("f-1");
      // confirm field is share_url, NOT space_share_url
      expect(
        (data as unknown as Record<string, unknown>).space_share_url,
      ).toBeUndefined();
    });
    expect(calls[0]).toEqual({ fileid: "f-1" });
  });
});

describe("drive_file_share — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("drive_file_share — U2/U3 zod input validation", () => {
  test("U2: missing fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: non-string fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: 1 }).success).toBe(false);
  });
});

describe("drive_file_share — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50150, "share blocked");
      }),
    );
    const res = await call({ fileid: "f" });
    assertMcpError(res, 50150);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ fileid: "f" });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(202, "odd");
      }),
    );
    const res = await call({ fileid: "f" });
    assertMcpError(res, 202);
    expect(res.content[0]?.text).toContain("odd");
  });
});
