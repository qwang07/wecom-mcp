import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetContentPrivCreateRuleRequest,
  SmartsheetContentPrivCreateRuleResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetContentPrivCreateRuleResponse = {
  errcode: 0,
  errmsg: "ok",
  rule_id: 42,
};

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_content_priv_create_rule");
}
const stubApi = (contentPrivCreateRule: SmartsheetApi["contentPrivCreateRule"]) =>
  stubSmartsheetApi({ contentPrivCreateRule });

describe("doc_smartsheet_content_priv_create_rule — U1 success", () => {
  test("returns rule_id", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", name: "Custom" });
    assertMcpSuccess(res, (data: SmartsheetContentPrivCreateRuleResponse) => {
      expect(data.rule_id).toBe(42);
    });
  });

  test("forwards docid + name", async () => {
    const calls: SmartsheetContentPrivCreateRuleRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d1", name: "MyRule" });
    expect(calls[0]?.docid).toBe("d1");
    expect(calls[0]?.name).toBe("MyRule");
  });
});

describe("doc_smartsheet_content_priv_create_rule — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_content_priv_create_rule — U2/U3 zod validation", () => {
  test("U2: missing docid / name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ name: "X" }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d" }).success).toBe(false);
  });

  test("U3: empty name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ docid: "d", name: "" }).success).toBe(false);
  });

  test("U3: empty docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ docid: "", name: "X" }).success).toBe(false);
  });
});

describe("doc_smartsheet_content_priv_create_rule — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces (e.g. duplicate or 20-rule cap)", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50420, "rule cap exceeded");
      }),
    );
    const res = await call({ docid: "d", name: "X" });
    assertMcpError(res, 50420);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7734, "odd");
      }),
    );
    const res = await call({ docid: "d", name: "X" });
    assertMcpError(res, 7734);
    expect(res.content[0]?.text).toContain("odd");
  });
});
