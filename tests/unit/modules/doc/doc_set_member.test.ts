import { describe, expect, test } from "bun:test";
import { registerDocPermissionTools } from "../../../../src/modules/doc/tools/permission-tools";
import { WeComApiError } from "../../../../src/errors";
import type { DocPermissionApi } from "../../../../src/modules/doc/api/permission";
import type {
  DocMemberUpdateEntry,
  DocSetMemberRequest,
  DocSetMemberResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubDocPermissionApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: DocSetMemberResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: DocPermissionApi): ToolView {
  const server = makeServer();
  registerDocPermissionTools(server, api);
  return getRegisteredTool(server, "doc_set_member");
}
const stubApi = (setMember: DocPermissionApi["setMember"]) =>
  stubDocPermissionApi({ setMember });

const userEntry: DocMemberUpdateEntry = { type: 1, userid: "u1", auth: 2 };
const extEntry: DocMemberUpdateEntry = {
  type: 1,
  tmp_external_userid: "ext_1",
  auth: 1,
};

describe("doc_set_member — U1 success", () => {
  test("update_file_member_list only accepted", async () => {
    const calls: DocSetMemberRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    const res = await call({
      docid: "d1",
      update_file_member_list: [userEntry, extEntry],
    });
    assertMcpSuccess(res);
    expect(calls[0]?.docid).toBe("d1");
    expect(calls[0]?.update_file_member_list).toHaveLength(2);
    expect(calls[0]?.del_file_member_list).toBeUndefined();
  });

  test("del_file_member_list only accepted", async () => {
    const calls: DocSetMemberRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    const res = await call({
      docid: "d1",
      del_file_member_list: [{ type: 1, userid: "u1" }],
    });
    assertMcpSuccess(res);
    expect(calls[0]?.del_file_member_list).toHaveLength(1);
    expect(calls[0]?.update_file_member_list).toBeUndefined();
  });

  test("both update and del lists in one call accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d1",
      update_file_member_list: [userEntry],
      del_file_member_list: [{ type: 1, userid: "u2" }],
    });
    assertMcpSuccess(res);
  });
});

describe("doc_set_member — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_set_member — U2/U3 zod validation", () => {
  test("U2: missing docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ update_file_member_list: [userEntry] }).success,
    ).toBe(false);
  });

  test("U3: empty docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "",
        update_file_member_list: [userEntry],
      }).success,
    ).toBe(false);
  });

  test("U3: entry type != 1 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        update_file_member_list: [{ type: 2, userid: "u1", auth: 1 }],
      }).success,
    ).toBe(false);
  });
});

describe("doc_set_member — X1/X2/X3/X4 XOR per entry", () => {
  test("X1: both userid AND tmp_external_userid rejected (update)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        update_file_member_list: [
          { type: 1, userid: "u1", tmp_external_userid: "ext_1", auth: 1 },
        ],
      }).success,
    ).toBe(false);
  });

  test("X2: neither userid NOR tmp_external_userid rejected (update)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        update_file_member_list: [{ type: 1, auth: 1 }],
      }).success,
    ).toBe(false);
  });

  test("X3: only userid accepted (update)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        update_file_member_list: [userEntry],
      }).success,
    ).toBe(true);
  });

  test("X4: only tmp_external_userid accepted (update)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        update_file_member_list: [extEntry],
      }).success,
    ).toBe(true);
  });

  test("X1/X2 also enforced on del entries", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        del_file_member_list: [
          { type: 1, userid: "u1", tmp_external_userid: "x" },
        ],
      }).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({
        docid: "d",
        del_file_member_list: [{ type: 1 }],
      }).success,
    ).toBe(false);
  });
});

describe("doc_set_member — A1/A2/A3 auth enum", () => {
  test("A1: auth=4 (not in {1,2,7}) rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        update_file_member_list: [{ type: 1, userid: "u1", auth: 4 }],
      }).success,
    ).toBe(false);
  });

  test("A2: auth 1, 2, 7 all accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    for (const auth of [1, 2, 7]) {
      expect(
        inputSchema.safeParse({
          docid: "d",
          update_file_member_list: [{ type: 1, userid: "u1", auth }],
        }).success,
      ).toBe(true);
    }
  });

  test("A3: non-integer auth rejected at zod", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({
        docid: "d",
        update_file_member_list: [{ type: 1, userid: "u1", auth: "1" }],
      }).success,
    ).toBe(false);
  });

  test("del entries must NOT carry auth (omitted)", () => {
    const calls: DocSetMemberRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    return call({
      docid: "d",
      del_file_member_list: [{ type: 1, userid: "u1" }],
    }).then(() => {
      expect((calls[0]?.del_file_member_list?.[0] as Record<string, unknown>).auth).toBeUndefined();
    });
  });
});

describe("doc_set_member — B1/B2/B3 batch limits", () => {
  test("B1: 100 update entries at limit accepted (single call)", async () => {
    const calls: DocSetMemberRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    const entries: DocMemberUpdateEntry[] = Array.from({ length: 100 }, (_, i) => ({
      type: 1,
      userid: `u${i}`,
      auth: 1,
    }));
    const res = await call({ docid: "d", update_file_member_list: entries });
    assertMcpSuccess(res);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.update_file_member_list).toHaveLength(100);
  });

  test("B1: 100 del entries at limit accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const entries = Array.from({ length: 100 }, (_, i) => ({
      type: 1 as const,
      userid: `u${i}`,
    }));
    const res = await call({ docid: "d", del_file_member_list: entries });
    assertMcpSuccess(res);
  });

  test("B2: 101 update entries rejected at zod (over cap)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const entries: DocMemberUpdateEntry[] = Array.from({ length: 101 }, (_, i) => ({
      type: 1,
      userid: `u${i}`,
      auth: 1,
    }));
    expect(
      inputSchema.safeParse({ docid: "d", update_file_member_list: entries })
        .success,
    ).toBe(false);
  });

  test("B2: 101 del entries rejected at zod", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const entries = Array.from({ length: 101 }, (_, i) => ({
      type: 1 as const,
      userid: `u${i}`,
    }));
    expect(
      inputSchema.safeParse({ docid: "d", del_file_member_list: entries })
        .success,
    ).toBe(false);
  });

  test("B3: neither update nor del list present rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d" });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(
      /update_file_member_list|del_file_member_list|at least one/i,
    );
  });

  test("B3: both lists empty rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d",
      update_file_member_list: [],
      del_file_member_list: [],
    });
    expect(res.isError).toBe(true);
  });
});

describe("doc_set_member — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50442, "userid not found");
      }),
    );
    const res = await call({
      docid: "d",
      update_file_member_list: [userEntry],
    });
    assertMcpError(res, 50442);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7744, "odd");
      }),
    );
    const res = await call({
      docid: "d",
      update_file_member_list: [userEntry],
    });
    assertMcpError(res, 7744);
    expect(res.content[0]?.text).toContain("odd");
  });
});
