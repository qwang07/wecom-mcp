import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetDeleteRecordsRequest,
  SmartsheetDeleteRecordsResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetDeleteRecordsResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_delete_records");
}
const stubApi = (deleteRecords: SmartsheetApi["deleteRecords"]) =>
  stubSmartsheetApi({ deleteRecords });

describe("doc_smartsheet_delete_records — U1 success", () => {
  test("single record id accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", sheet_id: "s", record_ids: ["r1"] });
    assertMcpSuccess(res);
  });

  test("batch of ids forwarded", async () => {
    const calls: SmartsheetDeleteRecordsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s", record_ids: ["r1", "r2", "r3"] });
    expect(calls[0]?.record_ids).toEqual(["r1", "r2", "r3"]);
  });
});

describe("doc_smartsheet_delete_records — destructiveHint", () => {
  test("registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.destructiveHint).toBe(true);
    expect(annotations?.readOnlyHint).toBeUndefined();
  });
});

describe("doc_smartsheet_delete_records — U2/U3 zod validation", () => {
  test("U2: missing required fields rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ sheet_id: "s", record_ids: ["r"] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", record_ids: ["r"] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s" }).success).toBe(false);
  });

  test("U3: empty record_ids array rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", record_ids: [] }).success,
    ).toBe(false);
  });

  test("U3: empty string element rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", record_ids: [""] }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_delete_records — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50330, "not found");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", record_ids: ["r"] });
    assertMcpError(res, 50330);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7725, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", record_ids: ["r"] });
    assertMcpError(res, 7725);
    expect(res.content[0]?.text).toContain("odd");
  });
});
