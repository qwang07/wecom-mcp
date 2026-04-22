import { describe, test, expect } from "bun:test";
import { registerPermissionTools } from "../../../../src/modules/drive/tools/permission-tools";
import { WeComApiError } from "../../../../src/errors";
import type { PermissionApi } from "../../../../src/modules/drive/api/permission";
import type { SpaceShareResponse, SpaceShareRequest} from "../../../../src/modules/drive/api/types";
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
  return getRegisteredTool(server, "drive_share_space");
}
const stubApi = (spaceShare: PermissionApi["spaceShare"]) =>
  stubPermissionApi({ spaceShare });

const ok: SpaceShareResponse = {
  errcode: 0,
  errmsg: "ok",
  space_share_url: "https://wework.example/invite/s1?token=xyz",
};

describe("drive_share_space — U1 success", () => {
  test("returns space_share_url (plural URL field) and forwards spaceid", async () => {
    const calls: SpaceShareRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ spaceid: "s1" });
    assertMcpSuccess(res, (data: SpaceShareResponse) => {
      expect(data.space_share_url).toContain("/invite/s1");
    });
    expect(calls[0]).toEqual({ spaceid: "s1" });
  });
});

describe("drive_share_space — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("drive_share_space — U2/U3 zod input validation", () => {
  test("U2: missing spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: non-string spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: 1 }).success).toBe(false);
  });
});

describe("drive_share_space — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50110, "share disabled");
      }),
    );
    const res = await call({ spaceid: "s" });
    assertMcpError(res, 50110);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ spaceid: "s" });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(555, "rare");
      }),
    );
    const res = await call({ spaceid: "s" });
    assertMcpError(res, 555);
    expect(res.content[0]?.text).toContain("rare");
  });
});
