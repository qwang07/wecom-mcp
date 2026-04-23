import { describe, test, expect } from "bun:test";
import { registerSpaceTools } from "../../../../src/modules/drive/tools/space-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SpaceApi } from "../../../../src/modules/drive/api/space";
import type { WeComBaseResponse, SpaceDismissRequest} from "../../../../src/modules/drive/api/types";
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
  return getRegisteredTool(server, "drive_dismiss_space");
}
const stubApi = (dismiss: SpaceApi["dismiss"]) => stubSpaceApi({ dismiss });

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };

describe("drive_dismiss_space — U1 success", () => {
  test("valid input forwards spaceid and returns MCP success", async () => {
    const calls: SpaceDismissRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ spaceid: "s1" });
    assertMcpSuccess(res);
    expect(calls[0]).toEqual({ spaceid: "s1" });
    expect(res.content[0]?.text).toContain("s1");
  });
});

describe("drive_dismiss_space — D1 destructive annotation", () => {
  test("tool is registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.destructiveHint).toBe(true);
  });
});

describe("drive_dismiss_space — U2/U3 zod input validation", () => {
  test("U2: missing spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: non-string spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: 1 }).success).toBe(false);
  });
});

describe("drive_dismiss_space — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50004, "cannot dismiss");
      }),
    );
    const res = await call({ spaceid: "x" });
    assertMcpError(res, 50004);
  });

  test("U6: catalogued errcode gets suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ spaceid: "x" });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(666666, "nope");
      }),
    );
    const res = await call({ spaceid: "x" });
    assertMcpError(res, 666666);
    expect(res.content[0]?.text).toContain("nope");
  });
});
