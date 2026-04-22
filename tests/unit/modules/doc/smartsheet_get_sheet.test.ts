import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetGetSheetRequest,
  SmartsheetGetSheetResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/smartsheet_get_sheet.success.json";

const canonicalResponse = fixture as SmartsheetGetSheetResponse;

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_get_sheet");
}
const stubApi = (getSheet: SmartsheetApi["getSheet"]) => stubSmartsheetApi({ getSheet });

describe("doc_smartsheet_get_sheet — U1 success", () => {
  test("returns sheet_list with 3 distinct types", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d" });
    assertMcpSuccess(res, (data: SmartsheetGetSheetResponse) => {
      expect(data.sheet_list).toHaveLength(3);
      expect(data.sheet_list[0]?.type).toBe("smartsheet");
      expect(data.sheet_list[1]?.type).toBe("dashboard");
      expect(data.sheet_list[2]?.type).toBe("external");
    });
  });

  test("forwards docid only when optional fields omitted", async () => {
    const calls: SmartsheetGetSheetRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d" });
    expect(calls[0]?.docid).toBe("d");
    expect(calls[0]?.sheet_id).toBeUndefined();
    expect(calls[0]?.need_all_type_sheet).toBeUndefined();
  });

  test("forwards sheet_id filter + need_all_type_sheet", async () => {
    const calls: SmartsheetGetSheetRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s1", need_all_type_sheet: true });
    expect(calls[0]?.sheet_id).toBe("s1");
    expect(calls[0]?.need_all_type_sheet).toBe(true);
  });
});

describe("doc_smartsheet_get_sheet — readOnlyHint", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_smartsheet_get_sheet — U2/U3 zod validation", () => {
  test("U2: missing docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: empty docid rejected; non-boolean need_all_type_sheet rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "" }).success).toBe(false);
    expect(
      inputSchema.safeParse({ docid: "d", need_all_type_sheet: "true" }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_get_sheet — E1 forward-compat passthrough", () => {
  test("unknown SmartSheetType value flows through untouched", async () => {
    const augmented: SmartsheetGetSheetResponse = {
      errcode: 0,
      errmsg: "ok",
      sheet_list: [
        { sheet_id: "sx", title: "Future", is_visible: true, type: "future_kind" as never },
      ],
    };
    const { call } = registerAndGet(stubApi(async () => augmented));
    const res = await call({ docid: "d" });
    assertMcpSuccess(res, (data: SmartsheetGetSheetResponse) => {
      expect(data.sheet_list[0]?.type).toBe("future_kind" as never);
    });
  });
});

describe("doc_smartsheet_get_sheet — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50230, "not found");
      }),
    );
    const res = await call({ docid: "d" });
    assertMcpError(res, 50230);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7714, "odd");
      }),
    );
    const res = await call({ docid: "d" });
    assertMcpError(res, 7714);
    expect(res.content[0]?.text).toContain("odd");
  });
});
