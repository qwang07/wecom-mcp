import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetDeleteViewsRequest,
  SmartsheetDeleteViewsResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetDeleteViewsResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_delete_views");
}
const stubApi = (deleteViews: SmartsheetApi["deleteViews"]) =>
  stubSmartsheetApi({ deleteViews });

describe("doc_smartsheet_delete_views — U1 success", () => {
  test("single view id accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", sheet_id: "s", view_ids: ["v1"] });
    assertMcpSuccess(res);
  });

  test("batch of multiple ids accepted + forwarded", async () => {
    const calls: SmartsheetDeleteViewsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s", view_ids: ["v1", "v2", "v3"] });
    expect(calls[0]?.view_ids).toEqual(["v1", "v2", "v3"]);
  });
});

describe("doc_smartsheet_delete_views — destructiveHint", () => {
  test("registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.destructiveHint).toBe(true);
    expect(annotations?.readOnlyHint).toBeUndefined();
  });
});

describe("doc_smartsheet_delete_views — U2/U3 zod validation", () => {
  test("U2: missing docid / sheet_id / view_ids rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ sheet_id: "s", view_ids: ["v"] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", view_ids: ["v"] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s" }).success).toBe(false);
  });

  test("U3: empty view_ids array rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", view_ids: [] }).success,
    ).toBe(false);
  });

  test("U3: empty string view_id element rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", view_ids: [""] }).success,
    ).toBe(false);
  });

  test("U3: non-string element rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", view_ids: [123] }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_delete_views — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50250, "not found");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", view_ids: ["v"] });
    assertMcpError(res, 50250);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7717, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", view_ids: ["v"] });
    assertMcpError(res, 7717);
    expect(res.content[0]?.text).toContain("odd");
  });
});
