import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetAddRecordsRequest,
  SmartsheetAddRecordsResponse,
} from "../../../../src/modules/doc/api/types";
import type { AddRecord } from "../../../../src/schemas/smartsheet";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetAddRecordsResponse = {
  errcode: 0,
  errmsg: "ok",
  records: [
    { record_id: "rec_001", values: { Task: [{ type: "text", text: "Do the thing" }] } },
  ],
};

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_add_records");
}
const stubApi = (addRecords: SmartsheetApi["addRecords"]) =>
  stubSmartsheetApi({ addRecords });

const record: AddRecord = {
  values: { Task: [{ type: "text", text: "Do X" }], Done: false, Amount: 42 },
};

describe("doc_smartsheet_add_records — U1 success", () => {
  test("single record with text/checkbox/number values accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", sheet_id: "s", records: [record] });
    assertMcpSuccess(res, (data: SmartsheetAddRecordsResponse) => {
      expect(data.records).toHaveLength(1);
      expect(data.records[0]?.record_id).toBe("rec_001");
    });
  });

  test("forwards records payload + key_type passthrough", async () => {
    const calls: SmartsheetAddRecordsRequest[] = [];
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
    expect(calls[0]?.records).toHaveLength(1);
  });

  test("omits key_type when not provided", async () => {
    const calls: SmartsheetAddRecordsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s", records: [record] });
    expect(calls[0]?.key_type).toBeUndefined();
  });

  test("batch 500 records at recommended cap accepted", async () => {
    const batch: AddRecord[] = Array.from({ length: 500 }, (_, i) => ({
      values: { Task: [{ type: "text", text: `t${i}` }] },
    }));
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", sheet_id: "s", records: batch });
    assertMcpSuccess(res);
  });
});

describe("doc_smartsheet_add_records — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_add_records — U2/U3 zod validation", () => {
  test("U2: missing required top-level fields rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ sheet_id: "s", records: [record] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", records: [record] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s" }).success).toBe(false);
  });

  test("U3: empty records array rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", records: [] }).success,
    ).toBe(false);
  });

  test("U3: record missing values rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        records: [{} as AddRecord],
      }).success,
    ).toBe(false);
  });

  test("U3: key_type outside enum rejected", () => {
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

  test("U3: key_type TITLE / ID accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    for (const kt of [
      "CELL_VALUE_KEY_TYPE_FIELD_TITLE",
      "CELL_VALUE_KEY_TYPE_FIELD_ID",
    ]) {
      expect(
        inputSchema.safeParse({
          docid: "d",
          sheet_id: "s",
          key_type: kt,
          records: [record],
        }).success,
      ).toBe(true);
    }
  });
});

describe("doc_smartsheet_add_records — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50320, "cell validation");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", records: [record] });
    assertMcpError(res, 50320);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7724, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", records: [record] });
    assertMcpError(res, 7724);
    expect(res.content[0]?.text).toContain("odd");
  });
});
