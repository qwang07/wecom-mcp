import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetUpdateRecordsRequest,
  SmartsheetUpdateRecordsResponse,
} from "../../../../src/modules/doc/api/types";
import type { CommonRecord } from "../../../../src/schemas/smartsheet";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetUpdateRecordsResponse = {
  errcode: 0,
  errmsg: "ok",
  records: [
    { record_id: "rec_001", values: { Task: [{ type: "text", text: "Updated" }] } },
  ],
};

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_update_records");
}
const stubApi = (updateRecords: SmartsheetApi["updateRecords"]) =>
  stubSmartsheetApi({ updateRecords });

const record: CommonRecord = {
  record_id: "rec_001",
  values: { Task: [{ type: "text", text: "New text" }], Done: true },
};

describe("doc_smartsheet_update_records — U1 success", () => {
  test("partial record (only some cells) accepted", async () => {
    const partial: CommonRecord = {
      record_id: "rec_001",
      values: { Done: true }, // only 1 cell updated
    };
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", sheet_id: "s", records: [partial] });
    assertMcpSuccess(res);
  });

  test("forwards records + key_type passthrough", async () => {
    const calls: SmartsheetUpdateRecordsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d",
      sheet_id: "s",
      key_type: "CELL_VALUE_KEY_TYPE_FIELD_ID",
      records: [record],
    });
    expect(calls[0]?.key_type).toBe("CELL_VALUE_KEY_TYPE_FIELD_ID");
    expect(calls[0]?.records[0]?.record_id).toBe("rec_001");
  });

  test("batch multi-record accepted", async () => {
    const batch: CommonRecord[] = Array.from({ length: 20 }, (_, i) => ({
      record_id: `rec_${i}`,
      values: { Task: [{ type: "text", text: `upd${i}` }] },
    }));
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", sheet_id: "s", records: batch });
    assertMcpSuccess(res);
  });
});

describe("doc_smartsheet_update_records — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_update_records — U2/U3 zod validation", () => {
  test("U2: missing required fields rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ sheet_id: "s", records: [record] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", records: [record] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s" }).success).toBe(false);
  });

  test("U3: empty records array rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", records: [] }).success,
    ).toBe(false);
  });

  test("U3: record missing record_id rejected (spec requires it)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        records: [{ values: { Task: [] } } as unknown as CommonRecord],
      }).success,
    ).toBe(false);
  });

  test("U3: empty record_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        records: [{ record_id: "", values: {} }],
      }).success,
    ).toBe(false);
  });

  test("U3: key_type bogus rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        key_type: "CELL_VALUE_KEY_TYPE_BOGUS",
        records: [record],
      }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_update_records — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50340, "record not found");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", records: [record] });
    assertMcpError(res, 50340);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7726, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", records: [record] });
    assertMcpError(res, 7726);
    expect(res.content[0]?.text).toContain("odd");
  });
});
