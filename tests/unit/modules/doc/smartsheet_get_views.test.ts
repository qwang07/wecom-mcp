import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetGetViewsRequest,
  SmartsheetGetViewsResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/smartsheet_get_views.success.json";

const canonicalResponse = fixture as unknown as SmartsheetGetViewsResponse;

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_get_views");
}
const stubApi = (getViews: SmartsheetApi["getViews"]) => stubSmartsheetApi({ getViews });

describe("doc_smartsheet_get_views — U1 success", () => {
  test("returns views[] with total/has_more/next", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpSuccess(res, (data: SmartsheetGetViewsResponse) => {
      expect(data.views).toHaveLength(3);
      expect(data.total).toBe(3);
      expect(data.has_more).toBe(false);
      expect(data.views[0]?.view_type).toBe("VIEW_TYPE_GRID");
      expect(data.views[1]?.view_type).toBe("VIEW_TYPE_GANTT");
    });
  });

  test("forwards all optional params: view_ids + offset + limit", async () => {
    const calls: SmartsheetGetViewsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({
      docid: "d",
      sheet_id: "s",
      view_ids: ["v1", "v2"],
      offset: 10,
      limit: 50,
    });
    expect(calls[0]?.view_ids).toEqual(["v1", "v2"]);
    expect(calls[0]?.offset).toBe(10);
    expect(calls[0]?.limit).toBe(50);
  });

  test("omits optional fields when not provided (no undefined leak)", async () => {
    const calls: SmartsheetGetViewsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s" });
    expect(calls[0]?.view_ids).toBeUndefined();
    expect(calls[0]?.offset).toBeUndefined();
    expect(calls[0]?.limit).toBeUndefined();
  });
});

describe("doc_smartsheet_get_views — readOnlyHint", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_smartsheet_get_views — U2/U3 zod validation", () => {
  test("U2: missing docid / sheet_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ sheet_id: "s" }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d" }).success).toBe(false);
  });

  test("U3: limit=0 accepted (auto) + limit=1000 (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", limit: 0 }).success).toBe(true);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", limit: 1000 }).success).toBe(
      true,
    );
  });

  test("U3: limit=1001 rejected (out of range)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", limit: 1001 }).success).toBe(
      false,
    );
  });

  test("U3: limit=-1 rejected (negative)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", limit: -1 }).success).toBe(false);
  });

  test("U3: offset=-1 rejected + offset=0 accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", offset: -1 }).success).toBe(
      false,
    );
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", offset: 0 }).success).toBe(true);
  });

  test("U3: view_ids with empty-string element rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", view_ids: [""] }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_get_views — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50270, "not found");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpError(res, 50270);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7719, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpError(res, 7719);
    expect(res.content[0]?.text).toContain("odd");
  });
});
