import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetUpdateFieldsRequest,
  SmartsheetUpdateFieldsResponse,
} from "../../../../src/modules/doc/api/types";
import type { UpdateField } from "../../../../src/schemas/smartsheet";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetUpdateFieldsResponse = {
  errcode: 0,
  errmsg: "ok",
  fields: [{ field_id: "f1", field_title: "Renamed", field_type: "FIELD_TYPE_TEXT" }],
};

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_update_fields");
}
const stubApi = (updateFields: SmartsheetApi["updateFields"]) =>
  stubSmartsheetApi({ updateFields });

const renameField: UpdateField = {
  field_id: "f1",
  field_type: "FIELD_TYPE_TEXT",
  field_title: "New Name",
};
const propOnlyField: UpdateField = {
  field_id: "f2",
  field_type: "FIELD_TYPE_NUMBER",
  property_number: { decimal_places: "DECIMAL_PLACES_2", use_separate: true },
};

describe("doc_smartsheet_update_fields — U1 success", () => {
  test("rename-only accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", sheet_id: "s", fields: [renameField] });
    assertMcpSuccess(res);
  });

  test("property-only accepted + forwards passthrough property", async () => {
    const calls: SmartsheetUpdateFieldsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s", fields: [propOnlyField] });
    const sent = calls[0]?.fields[0] as unknown as {
      property_number: { decimal_places: string; use_separate: boolean };
    };
    expect(sent.property_number.decimal_places).toBe("DECIMAL_PLACES_2");
    expect(sent.property_number.use_separate).toBe(true);
  });

  test("both title + property accepted per field", async () => {
    const combined: UpdateField = {
      field_id: "f3",
      field_type: "FIELD_TYPE_SELECT",
      field_title: "New Label",
      property_select: { options: [{ id: "o1", text: "A" }] },
    };
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", sheet_id: "s", fields: [combined] });
    assertMcpSuccess(res);
  });

  test("batch multi-field forward", async () => {
    const calls: SmartsheetUpdateFieldsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d",
      sheet_id: "s",
      fields: [renameField, propOnlyField],
    });
    expect(calls[0]?.fields).toHaveLength(2);
  });
});

describe("doc_smartsheet_update_fields — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_update_fields — U2/U3 zod validation", () => {
  test("U2: missing required top-level fields rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ sheet_id: "s", fields: [renameField] }).success).toBe(
      false,
    );
    expect(inputSchema.safeParse({ docid: "d", fields: [renameField] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s" }).success).toBe(false);
  });

  test("U2: UpdateField missing field_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        fields: [
          { field_type: "FIELD_TYPE_TEXT", field_title: "T" } as unknown as UpdateField,
        ],
      }).success,
    ).toBe(false);
  });

  test("U2: UpdateField missing field_type rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        fields: [{ field_id: "f1", field_title: "T" } as unknown as UpdateField],
      }).success,
    ).toBe(false);
  });

  test("U3: FIELD_TYPE_FORMULA rejected (write-side)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        fields: [
          {
            field_id: "f1",
            field_type: "FIELD_TYPE_FORMULA",
            field_title: "X",
          } as unknown as UpdateField,
        ],
      }).success,
    ).toBe(false);
  });

  test("U3: empty fields array rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", fields: [] }).success,
    ).toBe(false);
  });

  test("U3: empty field_title rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        fields: [
          {
            field_id: "f1",
            field_type: "FIELD_TYPE_TEXT",
            field_title: "",
          } as UpdateField,
        ],
      }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_update_fields — at-least-one handler check", () => {
  test("UpdateField with ONLY field_id+field_type (no title, no property) rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d",
      sheet_id: "s",
      fields: [{ field_id: "f1", field_type: "FIELD_TYPE_TEXT" } as UpdateField],
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/field_title|property|at least one/i);
  });

  test("Mixed batch: one valid + one missing mutations → batch rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d",
      sheet_id: "s",
      fields: [
        renameField,
        { field_id: "f2", field_type: "FIELD_TYPE_NUMBER" } as UpdateField,
      ],
    });
    expect(res.isError).toBe(true);
  });
});

describe("doc_smartsheet_update_fields — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50300, "type mismatch");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", fields: [renameField] });
    assertMcpError(res, 50300);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7722, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", fields: [renameField] });
    assertMcpError(res, 7722);
    expect(res.content[0]?.text).toContain("odd");
  });
});
