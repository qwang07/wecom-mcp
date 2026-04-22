import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetUpdateViewRequest,
  SmartsheetUpdateViewResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetUpdateViewResponse = {
  errcode: 0,
  errmsg: "ok",
  view: { view_id: "v1", view_title: "Renamed", view_type: "VIEW_TYPE_GRID" },
};

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_update_view");
}
const stubApi = (updateView: SmartsheetApi["updateView"]) =>
  stubSmartsheetApi({ updateView });

describe("doc_smartsheet_update_view — U1 success", () => {
  test("title-only update forwards correctly", async () => {
    const calls: SmartsheetUpdateViewRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s", view_id: "v1", view_title: "New Name" });
    expect(calls[0]?.view_title).toBe("New Name");
    expect(calls[0]?.property).toBeUndefined();
  });

  test("property-only update (sort_spec etc.) forwards passthrough", async () => {
    const calls: SmartsheetUpdateViewRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d",
      sheet_id: "s",
      view_id: "v1",
      property: {
        sort_spec: { sort_list: [{ field_id: "f1", desc: true }] },
        filter_spec: { conjunction: "AND", conditions: [] },
      },
    });
    expect(calls[0]?.property).toHaveProperty("sort_spec");
    expect(calls[0]?.property).toHaveProperty("filter_spec");
  });

  test("both title + property forward", async () => {
    const calls: SmartsheetUpdateViewRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d",
      sheet_id: "s",
      view_id: "v1",
      view_title: "T",
      property: { group_spec: { field_id: "f1" } },
    });
    expect(calls[0]?.view_title).toBe("T");
    expect(calls[0]?.property).toHaveProperty("group_spec");
  });
});

describe("doc_smartsheet_update_view — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_update_view — U2/U3 zod validation", () => {
  test("U2: missing docid / sheet_id / view_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ sheet_id: "s", view_id: "v" }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", view_id: "v" }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s" }).success).toBe(false);
  });

  test("U3: empty required strings rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    for (const k of ["docid", "sheet_id", "view_id"] as const) {
      const payload = { docid: "d", sheet_id: "s", view_id: "v", [k]: "" };
      expect(inputSchema.safeParse(payload).success).toBe(false);
    }
  });

  test("U3: view_title non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        view_id: "v",
        view_title: 123,
      }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_update_view — PATCH partial-update (at-least-one) check", () => {
  test("neither title nor property → handler rejects (nothing to update)", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", sheet_id: "s", view_id: "v1" });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/view_title|property|at least one/i);
  });
});

describe("doc_smartsheet_update_view — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50260, "bad");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", view_id: "v", view_title: "T" });
    assertMcpError(res, 50260);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7718, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", view_id: "v", view_title: "T" });
    assertMcpError(res, 7718);
    expect(res.content[0]?.text).toContain("odd");
  });
});
