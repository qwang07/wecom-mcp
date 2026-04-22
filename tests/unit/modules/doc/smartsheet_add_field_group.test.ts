import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetAddFieldGroupRequest,
  SmartsheetAddFieldGroupResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetAddFieldGroupResponse = {
  errcode: 0,
  errmsg: "ok",
  field_group: {
    field_group_id: "fg_001",
    name: "Group A",
    children: [{ field_id: "f1" }, { field_id: "f2" }],
  },
};

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_add_field_group");
}
const stubApi = (addFieldGroup: SmartsheetApi["addFieldGroup"]) =>
  stubSmartsheetApi({ addFieldGroup });

describe("doc_smartsheet_add_field_group — U1 success", () => {
  test("name-only (no children) accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", sheet_id: "s", name: "Group A" });
    assertMcpSuccess(res, (data: SmartsheetAddFieldGroupResponse) => {
      expect(data.field_group.field_group_id).toBe("fg_001");
    });
  });

  test("with initial children forwarded correctly", async () => {
    const calls: SmartsheetAddFieldGroupRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d",
      sheet_id: "s",
      name: "Group A",
      children: [{ field_id: "f1" }, { field_id: "f2" }],
    });
    expect(calls[0]?.children).toHaveLength(2);
    expect(calls[0]?.children?.[0]?.field_id).toBe("f1");
  });

  test("children omitted: not forwarded as undefined", async () => {
    const calls: SmartsheetAddFieldGroupRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s", name: "Empty Group" });
    expect(calls[0]?.children).toBeUndefined();
  });
});

describe("doc_smartsheet_add_field_group — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_add_field_group — U2/U3 zod validation", () => {
  test("U2: missing required fields rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ sheet_id: "s", name: "G" }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", name: "G" }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s" }).success).toBe(false);
  });

  test("U3: empty name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", name: "" }).success,
    ).toBe(false);
  });

  test("U3: child with empty field_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        sheet_id: "s",
        name: "G",
        children: [{ field_id: "" }],
      }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_add_field_group — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces (e.g. duplicate name)", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50360, "duplicate name");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", name: "G" });
    assertMcpError(res, 50360);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7728, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", name: "G" });
    assertMcpError(res, 7728);
    expect(res.content[0]?.text).toContain("odd");
  });
});
