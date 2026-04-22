import { describe, expect, test } from "bun:test";
import { registerDocPermissionTools } from "../../../../src/modules/doc/tools/permission-tools";
import { WeComApiError } from "../../../../src/errors";
import type { DocPermissionApi } from "../../../../src/modules/doc/api/permission";
import type {
  DocSetJoinRuleRequest,
  DocSetJoinRuleResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubDocPermissionApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: DocSetJoinRuleResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: DocPermissionApi): ToolView {
  const server = makeServer();
  registerDocPermissionTools(server, api);
  return getRegisteredTool(server, "doc_set_join_rule");
}
const stubApi = (setJoinRule: DocPermissionApi["setJoinRule"]) =>
  stubDocPermissionApi({ setJoinRule });

describe("doc_set_join_rule — U1 success", () => {
  test("PATCH with subset of access_rule fields", async () => {
    const calls: DocSetJoinRuleRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    const res = await call({
      docid: "d1",
      enable_corp_internal: true,
      corp_internal_auth: 2,
    });
    assertMcpSuccess(res);
    expect(calls[0]?.docid).toBe("d1");
    expect(calls[0]?.enable_corp_internal).toBe(true);
    expect(calls[0]?.corp_internal_auth).toBe(2);
    // Omitted fields NOT forwarded
    expect(calls[0]?.enable_corp_external).toBeUndefined();
    expect(calls[0]?.ban_share_external).toBeUndefined();
  });

  test("update_co_auth_list: true with entries replaces ACL", async () => {
    const calls: DocSetJoinRuleRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    const res = await call({
      docid: "d1",
      update_co_auth_list: true,
      co_auth_list: [{ type: 2, departmentid: 10, auth: 1 }],
    });
    assertMcpSuccess(res);
    expect(calls[0]?.update_co_auth_list).toBe(true);
    expect(calls[0]?.co_auth_list).toHaveLength(1);
  });

  test("update_co_auth_list: true with empty array clears ACL", async () => {
    const calls: DocSetJoinRuleRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    const res = await call({
      docid: "d1",
      update_co_auth_list: true,
      co_auth_list: [],
    });
    assertMcpSuccess(res);
    expect(calls[0]?.update_co_auth_list).toBe(true);
    expect(calls[0]?.co_auth_list).toEqual([]);
  });

  test("docid only (minimal PATCH — no-op)", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d1" });
    assertMcpSuccess(res);
  });
});

describe("doc_set_join_rule — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_set_join_rule — U2/U3 zod validation", () => {
  test("U2: missing docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: empty docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ docid: "" }).success).toBe(false);
  });

  test("U3: corp_internal_auth outside {1,2} rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", corp_internal_auth: 4 }).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({ docid: "d", corp_internal_auth: 0 }).success,
    ).toBe(false);
  });

  test("U3: co_auth_list with auth outside {1,2} rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        update_co_auth_list: true,
        co_auth_list: [{ type: 2, departmentid: 1, auth: 7 }],
      }).success,
    ).toBe(false);
  });

  test("U3: co_auth_list entry with type != 2 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        update_co_auth_list: true,
        co_auth_list: [{ type: 1, departmentid: 1, auth: 1 }],
      }).success,
    ).toBe(false);
  });
});

describe("doc_set_join_rule — C1/C2 coupling constraints (handler)", () => {
  test("C1: enable_corp_internal=false without approve_only_by_admin=true rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d",
      enable_corp_internal: false,
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(
      /enable_corp_internal.*false.*corp_internal_approve_only_by_admin/is,
    );
  });

  test("C1: enable_corp_internal=false with approve_only_by_admin=false rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d",
      enable_corp_internal: false,
      corp_internal_approve_only_by_admin: false,
    });
    expect(res.isError).toBe(true);
  });

  test("C2: enable_corp_internal=false with approve_only_by_admin=true accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d",
      enable_corp_internal: false,
      corp_internal_approve_only_by_admin: true,
    });
    assertMcpSuccess(res);
  });

  test("C1: enable_corp_external=false + ban_share_external=false + approve_only_by_admin!=true rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d",
      enable_corp_external: false,
      ban_share_external: false,
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(
      /enable_corp_external.*ban_share_external.*corp_external_approve_only_by_admin/is,
    );
  });

  test("C2: enable_corp_external=false + ban_share_external=true accepted (no admin required)", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d",
      enable_corp_external: false,
      ban_share_external: true,
    });
    assertMcpSuccess(res);
  });

  test("C2: enable_corp_external=false + ban_share_external=false + approve_only_by_admin=true accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d",
      enable_corp_external: false,
      ban_share_external: false,
      corp_external_approve_only_by_admin: true,
    });
    assertMcpSuccess(res);
  });
});

describe("doc_set_join_rule — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50441, "no admin present");
      }),
    );
    const res = await call({
      docid: "d",
      corp_internal_approve_only_by_admin: true,
    });
    assertMcpError(res, 50441);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7743, "odd");
      }),
    );
    const res = await call({ docid: "d", enable_corp_internal: true });
    assertMcpError(res, 7743);
    expect(res.content[0]?.text).toContain("odd");
  });
});
