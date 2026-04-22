import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetUpdateFieldGroupRequest,
  SmartsheetUpdateFieldGroupResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetUpdateFieldGroupResponse = {
  errcode: 0,
  errmsg: "ok",
  field_group: {
    field_group_id: "fg_001",
    name: "Renamed",
    children: [{ field_id: "f1" }],
  },
};

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_update_field_group");
}
const stubApi = (updateFieldGroup: SmartsheetApi["updateFieldGroup"]) =>
  stubSmartsheetApi({ updateFieldGroup });

describe("doc_smartsheet_update_field_group — U1 success", () => {
  test("rename only accepted (children omitted, members untouched)", async () => {
    const calls: SmartsheetUpdateFieldGroupRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d",
      sheet_id: "s",
      field_group_id: "fg1",
      name: "New Name",
    });
    expect(calls[0]?.name).toBe("New Name");
    expect(calls[0]?.children).toBeUndefined();
  });

  test("children full-replacement accepted (no name)", async () => {
    const calls: SmartsheetUpdateFieldGroupRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d",
      sheet_id: "s",
      field_group_id: "fg1",
      children: [{ field_id: "fA" }, { field_id: "fB" }],
    });
    expect(calls[0]?.children).toHaveLength(2);
  });

  test("both name + children accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d",
      sheet_id: "s",
      field_group_id: "fg1",
      name: "Updated",
      children: [{ field_id: "f1" }],
    });
    assertMcpSuccess(res);
  });
});

describe("doc_smartsheet_update_field_group — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_update_field_group — U2/U3 zod validation", () => {
  test("U2: missing required fields rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ sheet_id: "s", field_group_id: "fg" }).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({ docid: "d", field_group_id: "fg" }).success,
    ).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s" }).success).toBe(false);
  });

  test("U3: empty field_group_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        field_group_id: "",
        name: "X",
      }).success,
    ).toBe(false);
  });

  test("U3: empty name rejected (when provided)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        field_group_id: "fg",
        name: "",
      }).success,
    ).toBe(false);
  });

  test("U3: child with empty field_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        field_group_id: "fg",
        children: [{ field_id: "" }],
      }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_update_field_group — at-least-one (handler)", () => {
  test("neither name nor children rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", sheet_id: "s", field_group_id: "fg" });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/name|children|at least one/i);
  });
});

describe("doc_smartsheet_update_field_group — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50380, "duplicate name");
      }),
    );
    const res = await call({
      docid: "d",
      sheet_id: "s",
      field_group_id: "fg",
      name: "X",
    });
    assertMcpError(res, 50380);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7730, "odd");
      }),
    );
    const res = await call({
      docid: "d",
      sheet_id: "s",
      field_group_id: "fg",
      name: "X",
    });
    assertMcpError(res, 7730);
    expect(res.content[0]?.text).toContain("odd");
  });
});
