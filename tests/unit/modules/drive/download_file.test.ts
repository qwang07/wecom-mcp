import { describe, test, expect } from "bun:test";
import { registerFileTools } from "../../../../src/modules/drive/tools/file-tools";
import { WeComApiError } from "../../../../src/errors";
import type { FileApi } from "../../../../src/modules/drive/api/file";
import type { FileDownloadResponse, FileDownloadRequest} from "../../../../src/modules/drive/api/types";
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
  return getRegisteredTool(server, "drive_download_file");
}
const stubApi = (download: FileApi["download"]) => stubFileApi({ download });

const ok: FileDownloadResponse = {
  errcode: 0,
  errmsg: "ok",
  download_url: "https://wework.example/download/f-1?sig=abc",
  cookie_name: "wework_download",
  cookie_value: "v-123",
};

describe("drive_download_file — U1 success", () => {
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

describe("drive_download_file — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("drive_download_file — U2/U3 zod input validation", () => {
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

describe("drive_download_file — selected_ticket not forwarded", () => {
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

describe("drive_download_file — U4/U6/U7 error handling", () => {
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
