import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetGetFieldsRequest,
  SmartsheetGetFieldsResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/smartsheet_get_fields.success.json";

const canonicalResponse = fixture as SmartsheetGetFieldsResponse;

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_get_fields");
}
const stubApi = (getFields: SmartsheetApi["getFields"]) => stubSmartsheetApi({ getFields });

describe("doc_smartsheet_get_fields — U1 success", () => {
  test("returns fields[] with property_* subtrees", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpSuccess(res, (data: SmartsheetGetFieldsResponse) => {
      expect(data.total).toBe(3);
      expect(data.fields).toHaveLength(3);
      expect(data.fields[1]?.field_type).toBe("FIELD_TYPE_NUMBER");
      expect(
        (data.fields[1] as unknown as { property_number: { decimal_places: string } })
          .property_number.decimal_places,
      ).toBe("DECIMAL_PLACES_2");
    });
  });

  test("forwards all optional filters + pagination", async () => {
    const calls: SmartsheetGetFieldsRequest[] = [];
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
      field_ids: ["f1"],
      field_titles: ["Task"],
      offset: 20,
      limit: 100,
    });
    expect(calls[0]?.view_id).toBe("v1");
    expect(calls[0]?.field_ids).toEqual(["f1"]);
    expect(calls[0]?.field_titles).toEqual(["Task"]);
    expect(calls[0]?.offset).toBe(20);
    expect(calls[0]?.limit).toBe(100);
  });

  test("omits optionals when not provided (no undefined leak)", async () => {
    const calls: SmartsheetGetFieldsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s" });
    expect(calls[0]?.view_id).toBeUndefined();
    expect(calls[0]?.field_ids).toBeUndefined();
    expect(calls[0]?.field_titles).toBeUndefined();
    expect(calls[0]?.offset).toBeUndefined();
    expect(calls[0]?.limit).toBeUndefined();
  });
});

describe("doc_smartsheet_get_fields — readOnlyHint", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_smartsheet_get_fields — U2/U3 zod validation", () => {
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

  test("U3: field_ids / field_titles empty-string elements rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", field_ids: [""] }).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", field_titles: [""] }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_get_fields — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50310, "bad");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpError(res, 50310);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7723, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpError(res, 7723);
    expect(res.content[0]?.text).toContain("odd");
  });
});
