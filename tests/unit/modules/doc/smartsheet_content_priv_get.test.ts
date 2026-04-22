import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetContentPrivGetRequest,
  SmartsheetContentPrivGetResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetContentPrivGetResponse = {
  errcode: 0,
  errmsg: "ok",
  rule_list: [
    { type: 1, priv_list: [] },
  ],
};

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_content_priv_get");
}
const stubApi = (contentPrivGet: SmartsheetApi["contentPrivGet"]) =>
  stubSmartsheetApi({ contentPrivGet });

describe("doc_smartsheet_content_priv_get — U1 success", () => {
  test("type=1 (all-member) accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", type: 1 });
    assertMcpSuccess(res, (data: SmartsheetContentPrivGetResponse) => {
      expect(data.rule_list).toHaveLength(1);
      expect(data.rule_list[0]?.type).toBe(1);
    });
  });

  test("type=2 with rule_id_list accepted + forwarded", async () => {
    const calls: SmartsheetContentPrivGetRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d", type: 2, rule_id_list: [1, 2, 3] });
    expect(calls[0]?.type).toBe(2);
    expect(calls[0]?.rule_id_list).toEqual([1, 2, 3]);
  });

  test("type=1 omits rule_id_list (no leak)", async () => {
    const calls: SmartsheetContentPrivGetRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d", type: 1 });
    expect(calls[0]?.rule_id_list).toBeUndefined();
  });
});

describe("doc_smartsheet_content_priv_get — readOnlyHint", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_smartsheet_content_priv_get — U2/U3 zod validation", () => {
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

  test("U3: rule_id_list with non-integer rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", type: 2, rule_id_list: [1.5] }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_content_priv_get — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50400, "bad");
      }),
    );
    const res = await call({ docid: "d", type: 1 });
    assertMcpError(res, 50400);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7732, "odd");
      }),
    );
    const res = await call({ docid: "d", type: 1 });
    assertMcpError(res, 7732);
    expect(res.content[0]?.text).toContain("odd");
  });
});
