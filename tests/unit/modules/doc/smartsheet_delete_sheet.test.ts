import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetDeleteSheetRequest,
  SmartsheetDeleteSheetResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetDeleteSheetResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_delete_sheet");
}
const stubApi = (deleteSheet: SmartsheetApi["deleteSheet"]) =>
  stubSmartsheetApi({ deleteSheet });

describe("doc_smartsheet_delete_sheet — U1 success", () => {
  test("returns success on valid request", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "dlc_ss", sheet_id: "aBc123" });
    assertMcpSuccess(res, (data: SmartsheetDeleteSheetResponse) =>
      expect(data.errcode).toBe(0),
    );
  });

  test("forwards docid + sheet_id", async () => {
    const calls: SmartsheetDeleteSheetRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d1", sheet_id: "s1" });
    expect(calls[0]?.docid).toBe("d1");
    expect(calls[0]?.sheet_id).toBe("s1");
  });
});

describe("doc_smartsheet_delete_sheet — destructiveHint", () => {
  test("registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.destructiveHint).toBe(true);
    expect(annotations?.readOnlyHint).toBeUndefined();
  });
});

describe("doc_smartsheet_delete_sheet — U2/U3 zod validation", () => {
  test("U2: missing docid / sheet_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ sheet_id: "s" }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d" }).success).toBe(false);
  });

  test("U3: empty strings rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ docid: "", sheet_id: "s" }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "" }).success).toBe(false);
  });
});

describe("doc_smartsheet_delete_sheet — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50210, "not found");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpError(res, 50210);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7712, "weird");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpError(res, 7712);
    expect(res.content[0]?.text).toContain("weird");
  });
});
