import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetContentPrivDeleteRuleRequest,
  SmartsheetContentPrivDeleteRuleResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetContentPrivDeleteRuleResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_content_priv_delete_rule");
}
const stubApi = (contentPrivDeleteRule: SmartsheetApi["contentPrivDeleteRule"]) =>
  stubSmartsheetApi({ contentPrivDeleteRule });

describe("doc_smartsheet_content_priv_delete_rule — U1 success", () => {
  test("single rule_id accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", rule_id_list: [42] });
    assertMcpSuccess(res);
  });

  test("batch ids forwarded", async () => {
    const calls: SmartsheetContentPrivDeleteRuleRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d", rule_id_list: [1, 2, 3] });
    expect(calls[0]?.rule_id_list).toEqual([1, 2, 3]);
  });
});

describe("doc_smartsheet_content_priv_delete_rule — destructiveHint", () => {
  test("registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.destructiveHint).toBe(true);
    expect(annotations?.readOnlyHint).toBeUndefined();
  });
});

describe("doc_smartsheet_content_priv_delete_rule — U2/U3 zod validation", () => {
  test("U2: missing required fields rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ rule_id_list: [1] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d" }).success).toBe(false);
  });

  test("U3: empty rule_id_list rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ docid: "d", rule_id_list: [] }).success).toBe(false);
  });

  test("U3: non-integer rule_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", rule_id_list: [1.5] }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_content_priv_delete_rule — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50440, "rule not found");
      }),
    );
    const res = await call({ docid: "d", rule_id_list: [42] });
    assertMcpError(res, 50440);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7736, "odd");
      }),
    );
    const res = await call({ docid: "d", rule_id_list: [42] });
    assertMcpError(res, 7736);
    expect(res.content[0]?.text).toContain("odd");
  });
});
