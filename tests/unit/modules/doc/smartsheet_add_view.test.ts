import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetAddViewRequest,
  SmartsheetAddViewResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/smartsheet_add_view.success.json";

const canonicalResponse = fixture as SmartsheetAddViewResponse;

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_add_view");
}
const stubApi = (addView: SmartsheetApi["addView"]) => stubSmartsheetApi({ addView });

const goodGrid = (
  overrides: Partial<SmartsheetAddViewRequest> = {},
): SmartsheetAddViewRequest => ({
  docid: "d",
  sheet_id: "s",
  view_title: "My View",
  view_type: "VIEW_TYPE_GRID",
  ...overrides,
});
const goodGantt: SmartsheetAddViewRequest = {
  docid: "d",
  sheet_id: "s",
  view_title: "Timeline",
  view_type: "VIEW_TYPE_GANTT",
  property_gantt: { start_date_field_id: "f_start", end_date_field_id: "f_end" },
};
const goodCal: SmartsheetAddViewRequest = {
  docid: "d",
  sheet_id: "s",
  view_title: "Cal",
  view_type: "VIEW_TYPE_CALENDAR",
  property_calendar: { start_date_field_id: "f_start", end_date_field_id: "f_end" },
};

describe("doc_smartsheet_add_view — U1 success", () => {
  test("grid view (no property) accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodGrid());
    assertMcpSuccess(res);
  });

  test("gantt view with property_gantt accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodGantt);
    assertMcpSuccess(res, (data: SmartsheetAddViewResponse) => {
      expect(data.view.view_type).toBe("VIEW_TYPE_GANTT");
    });
  });

  test("calendar view with property_calendar accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodCal);
    assertMcpSuccess(res);
  });

  test("forwards complete gantt request", async () => {
    const calls: SmartsheetAddViewRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call(goodGantt);
    expect(calls[0]?.property_gantt).toEqual({
      start_date_field_id: "f_start",
      end_date_field_id: "f_end",
    });
    expect(calls[0]?.property_calendar).toBeUndefined();
  });
});

describe("doc_smartsheet_add_view — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_add_view — U2/U3 zod input validation", () => {
  test("U2: missing required fields rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", view_title: "T" }).success).toBe(
      false,
    );
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", view_type: "VIEW_TYPE_GRID" }).success,
    ).toBe(false);
  });

  test("U3: empty view_title rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodGrid({ view_title: "" })).success).toBe(false);
  });

  test("U3: view_type outside 5-value enum rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodGrid({ view_type: "VIEW_TYPE_PIVOT" as never }),
      ).success,
    ).toBe(false);
  });

  test("U3: property_gantt with missing field_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        ...goodGrid({ view_type: "VIEW_TYPE_GANTT" }),
        property_gantt: { start_date_field_id: "f" },
      }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_add_view — conditional property rules (handler-level)", () => {
  test("Gantt without property_gantt rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodGrid({ view_type: "VIEW_TYPE_GANTT" }));
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/property_gantt/i);
  });

  test("Calendar without property_calendar rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodGrid({ view_type: "VIEW_TYPE_CALENDAR" }));
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/property_calendar/i);
  });

  test("Grid with property_gantt rejected (extra property forbidden)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({
      ...goodGrid(),
      property_gantt: { start_date_field_id: "a", end_date_field_id: "b" },
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/property/i);
  });

  test("Gantt with BOTH property_gantt AND property_calendar rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({
      ...goodGrid({ view_type: "VIEW_TYPE_GANTT" }),
      property_gantt: { start_date_field_id: "a", end_date_field_id: "b" },
      property_calendar: { start_date_field_id: "a", end_date_field_id: "b" },
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/property/i);
  });

  test("Kanban without any property accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodGrid({ view_type: "VIEW_TYPE_KANBAN" }));
    assertMcpSuccess(res);
  });

  test("Gallery without any property accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodGrid({ view_type: "VIEW_TYPE_GALLERY" }));
    assertMcpSuccess(res);
  });
});

describe("doc_smartsheet_add_view — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50240, "limit");
      }),
    );
    const res = await call(goodGrid());
    assertMcpError(res, 50240);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7716, "odd");
      }),
    );
    const res = await call(goodGrid());
    assertMcpError(res, 7716);
    expect(res.content[0]?.text).toContain("odd");
  });
});
