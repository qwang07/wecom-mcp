import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetGetRecordsRequest,
  SmartsheetGetRecordsResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/smartsheet_get_records.success.json";

const canonicalResponse = fixture as unknown as SmartsheetGetRecordsResponse;

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_get_records");
}
const stubApi = (getRecords: SmartsheetApi["getRecords"]) =>
  stubSmartsheetApi({ getRecords });

describe("doc_smartsheet_get_records — U1 success", () => {
  test("returns FullRecord[] with metadata + ver", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpSuccess(res, (data: SmartsheetGetRecordsResponse) => {
      expect(data.records).toHaveLength(2);
      expect(data.ver).toBe(12);
      expect(data.records[0]?.create_time).toBe("1730476800000");
      expect(data.records[0]?.creator_user_id).toBe("u-alice");
    });
  });

  test("forwards all optional fields", async () => {
    const calls: SmartsheetGetRecordsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({
      docid: "d",
      sheet_id: "s",
      view_id: "v1",
      record_ids: ["r1"],
      key_type: "CELL_VALUE_KEY_TYPE_FIELD_ID",
      field_ids: ["f1"],
      offset: 10,
      limit: 50,
      ver: 5,
      sort: [{ field_id: "f1", desc: true }],
    });
    expect(calls[0]?.view_id).toBe("v1");
    expect(calls[0]?.record_ids).toEqual(["r1"]);
    expect(calls[0]?.key_type).toBe("CELL_VALUE_KEY_TYPE_FIELD_ID");
    expect(calls[0]?.field_ids).toEqual(["f1"]);
    expect(calls[0]?.offset).toBe(10);
    expect(calls[0]?.limit).toBe(50);
    expect(calls[0]?.ver).toBe(5);
    expect(calls[0]?.sort).toEqual([{ field_id: "f1", desc: true }]);
  });
});

describe("doc_smartsheet_get_records — readOnlyHint", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_smartsheet_get_records — U2/U3 zod validation", () => {
  test("U2: missing docid / sheet_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ sheet_id: "s" }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d" }).success).toBe(false);
  });

  test("U3: limit boundary 0/1000 accept; 1001/-1 reject", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", limit: 0 }).success).toBe(true);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", limit: 1000 }).success).toBe(
      true,
    );
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", limit: 1001 }).success).toBe(
      false,
    );
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", limit: -1 }).success).toBe(false);
  });

  test("U3: offset nonnegative", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", offset: 0 }).success).toBe(true);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", offset: -1 }).success).toBe(
      false,
    );
  });
});

describe("doc_smartsheet_get_records — sort/filter_spec mutex (handler)", () => {
  test("sort + filter_spec together rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({
      docid: "d",
      sheet_id: "s",
      sort: [{ field_id: "f1", desc: true }],
      filter_spec: { conjunction: "AND", conditions: [] },
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/sort.*filter_spec|mutually exclusive/i);
  });

  test("sort alone accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({
      docid: "d",
      sheet_id: "s",
      sort: [{ field_id: "f1", desc: false }],
    });
    assertMcpSuccess(res);
  });

  test("filter_spec alone accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({
      docid: "d",
      sheet_id: "s",
      filter_spec: { conjunction: "OR", conditions: [] },
    });
    assertMcpSuccess(res);
  });
});

describe("doc_smartsheet_get_records — column-select / key_type binding (handler)", () => {
  test("field_titles with key_type=ID rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({
      docid: "d",
      sheet_id: "s",
      key_type: "CELL_VALUE_KEY_TYPE_FIELD_ID",
      field_titles: ["Task"],
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/field_titles.*FIELD_TITLE|key_type/i);
  });

  test("field_ids with key_type=TITLE rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({
      docid: "d",
      sheet_id: "s",
      key_type: "CELL_VALUE_KEY_TYPE_FIELD_TITLE",
      field_ids: ["f1"],
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/field_ids.*FIELD_ID|key_type/i);
  });

  test("field_titles + key_type=TITLE accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({
      docid: "d",
      sheet_id: "s",
      key_type: "CELL_VALUE_KEY_TYPE_FIELD_TITLE",
      field_titles: ["Task"],
    });
    assertMcpSuccess(res);
  });

  test("field_ids + key_type=ID accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({
      docid: "d",
      sheet_id: "s",
      key_type: "CELL_VALUE_KEY_TYPE_FIELD_ID",
      field_ids: ["f1"],
    });
    assertMcpSuccess(res);
  });

  test("field_titles default key_type (TITLE) accepted (omit key_type)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d", sheet_id: "s", field_titles: ["Task"] });
    assertMcpSuccess(res);
  });
});

describe("doc_smartsheet_get_records — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50350, "bad");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpError(res, 50350);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7727, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpError(res, 7727);
    expect(res.content[0]?.text).toContain("odd");
  });
});
