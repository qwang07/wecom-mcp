import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetAddSheetRequest,
  SmartsheetAddSheetResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/smartsheet_add_sheet.success.json";

const canonicalResponse = fixture as SmartsheetAddSheetResponse;

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_add_sheet");
}
const stubApi = (addSheet: SmartsheetApi["addSheet"]) => stubSmartsheetApi({ addSheet });

describe("doc_smartsheet_add_sheet — U1 success", () => {
  test("returns generated sheet_id + title + index", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "dlc_ss" });
    assertMcpSuccess(res, (data: SmartsheetAddSheetResponse) => {
      expect(data.properties.sheet_id).toBe("aBc123");
      expect(data.properties.title).toBe("New Tab");
      expect(data.properties.index).toBe(3);
    });
  });

  test("forwards docid with optional properties", async () => {
    const calls: SmartsheetAddSheetRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d1", properties: { title: "T", index: 2 } });
    expect(calls[0]?.docid).toBe("d1");
    expect(calls[0]?.properties).toEqual({ title: "T", index: 2 });
  });

  test("properties omission accepted (WeCom assigns defaults)", async () => {
    const calls: SmartsheetAddSheetRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d1" });
    expect(calls[0]?.properties).toBeUndefined();
  });

  test("partial properties (title only) accepted", async () => {
    const calls: SmartsheetAddSheetRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d1", properties: { title: "Only Title" } });
    expect(calls[0]?.properties).toEqual({ title: "Only Title" });
  });
});

describe("doc_smartsheet_add_sheet — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_add_sheet — U2/U3 zod validation", () => {
  test("U2: missing docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: empty docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "" }).success).toBe(false);
  });

  test("U3: properties.index non-integer rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ docid: "d", properties: { index: 1.5 } }).success,
    ).toBe(false);
  });

  test("U3: properties.title non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ docid: "d", properties: { title: 1 } }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_add_sheet — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50200, "quota");
      }),
    );
    const res = await call({ docid: "d" });
    assertMcpError(res, 50200);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7711, "odd");
      }),
    );
    const res = await call({ docid: "d" });
    assertMcpError(res, 7711);
    expect(res.content[0]?.text).toContain("odd");
  });
});
