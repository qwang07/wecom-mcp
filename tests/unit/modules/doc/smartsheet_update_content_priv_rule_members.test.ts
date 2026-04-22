import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetContentPrivUpdateRuleMembersRequest,
  SmartsheetContentPrivUpdateRuleMembersResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetContentPrivUpdateRuleMembersResponse = {
  errcode: 0,
  errmsg: "ok",
};

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_update_content_priv_rule_members");
}
const stubApi = (
  contentPrivUpdateRuleMembers: SmartsheetApi["contentPrivUpdateRuleMembers"],
) => stubSmartsheetApi({ contentPrivUpdateRuleMembers });

describe("doc_smartsheet_update_content_priv_rule_members — U1 success", () => {
  test("add only accepted", async () => {
    const calls: SmartsheetContentPrivUpdateRuleMembersRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d",
      rule_id: 1,
      add_member_range: { userid_list: ["u1", "u2"] },
    });
    expect(calls[0]?.add_member_range?.userid_list).toEqual(["u1", "u2"]);
    expect(calls[0]?.del_member_range).toBeUndefined();
  });

  test("del only accepted", async () => {
    const calls: SmartsheetContentPrivUpdateRuleMembersRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d",
      rule_id: 1,
      del_member_range: { userid_list: ["u3"] },
    });
    expect(calls[0]?.del_member_range?.userid_list).toEqual(["u3"]);
    expect(calls[0]?.add_member_range).toBeUndefined();
  });

  test("both add + del accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d",
      rule_id: 1,
      add_member_range: { userid_list: ["u1"] },
      del_member_range: { userid_list: ["u2"] },
    });
    assertMcpSuccess(res);
  });
});

describe("doc_smartsheet_update_content_priv_rule_members — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_update_content_priv_rule_members — U2/U3 zod validation", () => {
  test("U2: missing docid / rule_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ rule_id: 1, add_member_range: { userid_list: ["u"] } }).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({ docid: "d", add_member_range: { userid_list: ["u"] } }).success,
    ).toBe(false);
  });

  test("U3: rule_id non-integer rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        rule_id: 1.5,
        add_member_range: { userid_list: ["u"] },
      }).success,
    ).toBe(false);
  });

  test("U3: empty userid in list rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        rule_id: 1,
        add_member_range: { userid_list: [""] },
      }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_update_content_priv_rule_members — at-least-one (handler)", () => {
  test("neither add nor del rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", rule_id: 1 });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/add_member_range|del_member_range|at least one/i);
  });
});

describe("doc_smartsheet_update_content_priv_rule_members — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces (e.g. 50-cap exceeded)", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50430, "member cap exceeded");
      }),
    );
    const res = await call({
      docid: "d",
      rule_id: 1,
      add_member_range: { userid_list: ["u"] },
    });
    assertMcpError(res, 50430);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7735, "odd");
      }),
    );
    const res = await call({
      docid: "d",
      rule_id: 1,
      add_member_range: { userid_list: ["u"] },
    });
    assertMcpError(res, 7735);
    expect(res.content[0]?.text).toContain("odd");
  });
});
