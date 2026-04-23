import { describe, test, expect } from "bun:test";
import { registerSpaceTools } from "../../../../src/modules/drive/tools/space-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SpaceApi } from "../../../../src/modules/drive/api/space";
import type { WeComBaseResponse, SpaceRenameRequest} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSpaceApi,
  stubSpaceCache,
  type ToolView,
} from "../../support/drive-test-helpers";

function registerAndGet(api: SpaceApi): ToolView {
  const server = makeServer();
  registerSpaceTools(server, api, stubSpaceCache(), undefined);
  return getRegisteredTool(server, "drive_rename_space");
}
const stubApi = (rename: SpaceApi["rename"]) => stubSpaceApi({ rename });

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };

describe("drive_rename_space — U1 success", () => {
  test("valid input forwards to api.rename and returns MCP success", async () => {
    const calls: SpaceRenameRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ spaceid: "s1", space_name: "new-name" });
    assertMcpSuccess(res);
    expect(calls[0]).toEqual({ spaceid: "s1", space_name: "new-name" });
    expect(res.content[0]?.text).toContain("new-name");
  });
});

describe("drive_rename_space — U2/U3 zod input validation", () => {
  test("U2: missing spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ space_name: "n" }).success).toBe(false);
  });

  test("U2: missing space_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: "s" }).success).toBe(false);
  });

  test("U3: empty space_name rejected (min length)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: "s", space_name: "" }).success).toBe(false);
  });

  test("U3: non-string spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: 42, space_name: "n" }).success).toBe(false);
  });
});

describe("drive_rename_space — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50003, "not found");
      }),
    );
    const res = await call({ spaceid: "x", space_name: "n" });
    assertMcpError(res, 50003);
  });

  test("U6: catalogued errcode gets suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ spaceid: "x", space_name: "n" });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(777777, "mystery");
      }),
    );
    const res = await call({ spaceid: "x", space_name: "n" });
    assertMcpError(res, 777777);
    expect(res.content[0]?.text).toContain("mystery");
  });
});
