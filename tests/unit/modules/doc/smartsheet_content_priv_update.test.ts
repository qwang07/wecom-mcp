import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetContentPrivUpdateRequest,
  SmartsheetContentPrivUpdateResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetContentPrivUpdateResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_content_priv_update");
}
const stubApi = (contentPrivUpdate: SmartsheetApi["contentPrivUpdate"]) =>
  stubSmartsheetApi({ contentPrivUpdate });

describe("doc_smartsheet_content_priv_update — U1 success", () => {
  test("type=1 (all-member) with priv_list accepted", async () => {
    const calls: SmartsheetContentPrivUpdateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d",
      type: 1,
      priv_list: [{ sheet_id: "s1", priv: 2 }],
    });
    expect(calls[0]?.type).toBe(1);
    expect(calls[0]?.priv_list).toHaveLength(1);
    expect(calls[0]?.rule_id).toBeUndefined();
  });

  test("type=2 with rule_id + name + priv_list accepted", async () => {
    const calls: SmartsheetContentPrivUpdateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d",
      type: 2,
      rule_id: 42,
      name: "Custom Rule",
      priv_list: [{ sheet_id: "s1", priv: 3 }],
    });
    expect(calls[0]?.rule_id).toBe(42);
    expect(calls[0]?.name).toBe("Custom Rule");
  });
});

describe("doc_smartsheet_content_priv_update — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_content_priv_update — U2/U3 zod validation", () => {
  test("U2: missing docid / type rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ type: 1 }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d" }).success).toBe(false);
  });

  test("U3: type outside {1, 2} rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ docid: "d", type: 0 }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", type: 3 }).success).toBe(false);
  });

  test("U3: rule_id non-integer rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", type: 2, rule_id: 1.5 }).success,
    ).toBe(false);
  });

  test("U3: empty name rejected (when provided)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", type: 2, rule_id: 1, name: "" }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_content_priv_update — type=2 ⇒ rule_id (handler)", () => {
  test("type=2 without rule_id rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", type: 2 });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/rule_id|type=2/i);
  });

  test("type=1 with rule_id rejected (must be omitted)", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", type: 1, rule_id: 42 });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/rule_id|type=1/i);
  });
});

describe("doc_smartsheet_content_priv_update — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50410, "shape error");
      }),
    );
    const res = await call({ docid: "d", type: 1 });
    assertMcpError(res, 50410);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7733, "odd");
      }),
    );
    const res = await call({ docid: "d", type: 1 });
    assertMcpError(res, 7733);
    expect(res.content[0]?.text).toContain("odd");
  });
});
