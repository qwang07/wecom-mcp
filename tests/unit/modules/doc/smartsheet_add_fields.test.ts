import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetAddFieldsRequest,
  SmartsheetAddFieldsResponse,
} from "../../../../src/modules/doc/api/types";
import type { AddField } from "../../../../src/schemas/smartsheet";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/smartsheet_add_fields.success.json";

const canonicalResponse = fixture as SmartsheetAddFieldsResponse;

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_add_fields");
}
const stubApi = (addFields: SmartsheetApi["addFields"]) =>
  stubSmartsheetApi({ addFields });

const textField: AddField = { field_title: "Task", field_type: "FIELD_TYPE_TEXT" };
const dateField: AddField = {
  field_title: "Due",
  field_type: "FIELD_TYPE_DATE_TIME",
  property_date_time: { format: "DATE_FORMAT_YYYY_MM_DD" },
};

describe("doc_smartsheet_add_fields — U1 success", () => {
  test("single text field accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d", sheet_id: "s", fields: [textField] });
    assertMcpSuccess(res, (data: SmartsheetAddFieldsResponse) => {
      expect(data.fields).toHaveLength(3);
      expect(data.fields[0]?.field_id).toBe("f001");
    });
  });

  test("multiple fields with properties forward correctly", async () => {
    const calls: SmartsheetAddFieldsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s", fields: [textField, dateField] });
    expect(calls[0]?.fields).toHaveLength(2);
    expect(calls[0]?.fields[1]?.field_type).toBe("FIELD_TYPE_DATE_TIME");
    expect(
      (calls[0]?.fields[1] as unknown as { property_date_time?: { format: string } })
        .property_date_time?.format,
    ).toBe("DATE_FORMAT_YYYY_MM_DD");
  });
});

describe("doc_smartsheet_add_fields — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_add_fields — U2/U3 zod validation", () => {
  test("U2: missing docid / sheet_id / fields rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ sheet_id: "s", fields: [textField] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", fields: [textField] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s" }).success).toBe(false);
  });

  test("U3: empty fields array rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", fields: [] }).success,
    ).toBe(false);
  });

  test("U3: empty field_title rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        fields: [{ field_title: "", field_type: "FIELD_TYPE_TEXT" }],
      }).success,
    ).toBe(false);
  });

  test("U3: FIELD_TYPE_FORMULA rejected (read-only; write-side excluded)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        fields: [{ field_title: "Computed", field_type: "FIELD_TYPE_FORMULA" }],
      }).success,
    ).toBe(false);
  });

  test("U3: unknown field_type rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        fields: [{ field_title: "X", field_type: "FIELD_TYPE_MYSTERY" }],
      }).success,
    ).toBe(false);
  });

  test("U3: all 24 writable field_types accepted (FIELD_TYPE_FORMULA excluded)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const writeable = [
      "FIELD_TYPE_TEXT",
      "FIELD_TYPE_NUMBER",
      "FIELD_TYPE_CHECKBOX",
      "FIELD_TYPE_DATE_TIME",
      "FIELD_TYPE_IMAGE",
      "FIELD_TYPE_ATTACHMENT",
      "FIELD_TYPE_USER",
      "FIELD_TYPE_URL",
      "FIELD_TYPE_SELECT",
      "FIELD_TYPE_SINGLE_SELECT",
      "FIELD_TYPE_CREATED_USER",
      "FIELD_TYPE_MODIFIED_USER",
      "FIELD_TYPE_CREATED_TIME",
      "FIELD_TYPE_MODIFIED_TIME",
      "FIELD_TYPE_PROGRESS",
      "FIELD_TYPE_PHONE_NUMBER",
      "FIELD_TYPE_EMAIL",
      "FIELD_TYPE_REFERENCE",
      "FIELD_TYPE_LOCATION",
      "FIELD_TYPE_CURRENCY",
      "FIELD_TYPE_WWGROUP",
      "FIELD_TYPE_AUTONUMBER",
      "FIELD_TYPE_PERCENTAGE",
      "FIELD_TYPE_BARCODE",
    ];
    expect(writeable).toHaveLength(24);
    for (const t of writeable) {
      expect(
        inputSchema.safeParse({
          docid: "d",
          sheet_id: "s",
          fields: [{ field_title: "X", field_type: t }],
        }).success,
      ).toBe(true);
    }
  });
});

describe("doc_smartsheet_add_fields — property passthrough", () => {
  test("per-type property subtree (property_select options) flows through", async () => {
    const selectField: AddField = {
      field_title: "Status",
      field_type: "FIELD_TYPE_SELECT",
      property_select: {
        options: [
          { id: "o1", text: "Open" },
          { id: "o2", text: "Done" },
        ],
      },
    };
    const calls: SmartsheetAddFieldsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s", fields: [selectField] });
    const sent = calls[0]?.fields[0] as unknown as {
      property_select: { options: Array<{ id: string; text: string }> };
    };
    expect(sent.property_select.options).toHaveLength(2);
  });
});

describe("doc_smartsheet_add_fields — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50280, "limit");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", fields: [textField] });
    assertMcpError(res, 50280);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7720, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", fields: [textField] });
    assertMcpError(res, 7720);
    expect(res.content[0]?.text).toContain("odd");
  });
});
