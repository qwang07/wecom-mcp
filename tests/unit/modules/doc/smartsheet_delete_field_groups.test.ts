import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetDeleteFieldGroupsRequest,
  SmartsheetDeleteFieldGroupsResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetDeleteFieldGroupsResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_delete_field_groups");
}
const stubApi = (deleteFieldGroups: SmartsheetApi["deleteFieldGroups"]) =>
  stubSmartsheetApi({ deleteFieldGroups });

describe("doc_smartsheet_delete_field_groups — U1 success", () => {
  test("single id accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", sheet_id: "s", field_group_ids: ["fg1"] });
    assertMcpSuccess(res);
  });

  test("batch ids forwarded", async () => {
    const calls: SmartsheetDeleteFieldGroupsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s", field_group_ids: ["fg1", "fg2", "fg3"] });
    expect(calls[0]?.field_group_ids).toEqual(["fg1", "fg2", "fg3"]);
  });
});

describe("doc_smartsheet_delete_field_groups — destructiveHint", () => {
  test("registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.destructiveHint).toBe(true);
    expect(annotations?.readOnlyHint).toBeUndefined();
  });
});

describe("doc_smartsheet_delete_field_groups — U2/U3 zod validation", () => {
  test("U2: missing required fields rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ sheet_id: "s", field_group_ids: ["fg"] }).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({ docid: "d", field_group_ids: ["fg"] }).success,
    ).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s" }).success).toBe(false);
  });

  test("U3: empty field_group_ids array rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", field_group_ids: [] }).success,
    ).toBe(false);
  });

  test("U3: empty string element rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", sheet_id: "s", field_group_ids: [""] }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_delete_field_groups — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50370, "not found");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", field_group_ids: ["fg"] });
    assertMcpError(res, 50370);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7729, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s", field_group_ids: ["fg"] });
    assertMcpError(res, 7729);
    expect(res.content[0]?.text).toContain("odd");
  });
});
