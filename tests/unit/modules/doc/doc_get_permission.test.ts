import { describe, expect, test } from "bun:test";
import { registerDocPermissionTools } from "../../../../src/modules/doc/tools/permission-tools";
import { WeComApiError } from "../../../../src/errors";
import type { DocPermissionApi } from "../../../../src/modules/doc/api/permission";
import type {
  DocGetPermissionRequest,
  DocGetPermissionResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubDocPermissionApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const canonical: DocGetPermissionResponse = {
  errcode: 0,
  errmsg: "ok",
  access_rule: {
    enable_corp_internal: true,
    corp_internal_auth: 1,
    enable_corp_external: false,
    corp_external_auth: 2, // read-write — exercises Doc-side enum range {1,2}
    corp_internal_approve_only_by_admin: false,
    corp_external_approve_only_by_admin: true,
    ban_share_external: false,
  },
  secure_setting: {
    enable_readonly_copy: false,
    enable_readonly_comment: true, // read-visible; not writable via doc_set_security
    watermark: {
      margin_type: 1, // 1=sparse, 2=dense (spec §4.4 line 5798)
      show_visitor_name: true,
      show_text: true,
      text: "confidential",
    },
  },
  doc_member_list: [
    { type: 1, userid: "u1", auth: 7 }, // admin
    { type: 1, userid: "u2", auth: 2 }, // read-write
    { type: 1, tmp_external_userid: "ext_1", auth: 1 }, // external readonly
  ],
  co_auth_list: [{ type: 2, departmentid: 10, auth: 1 }],
};

const emptyLists: DocGetPermissionResponse = {
  ...canonical,
  doc_member_list: [],
  co_auth_list: [],
};

function registerAndGet(api: DocPermissionApi): ToolView {
  const server = makeServer();
  registerDocPermissionTools(server, api);
  return getRegisteredTool(server, "doc_get_permission");
}
const stubApi = (getPermission: DocPermissionApi["getPermission"]) =>
  stubDocPermissionApi({ getPermission });

describe("doc_get_permission — U1 success", () => {
  test("returns Doc-side permission shape incl. enum range + external users", async () => {
    const { call } = registerAndGet(stubApi(async () => canonical));
    const res = await call({ docid: "d1" });
    assertMcpSuccess(res, (data: DocGetPermissionResponse) => {
      // corp_internal_auth ∈ {1,2} — DISTINCT from Drive's {1,4,255}
      expect(data.access_rule.corp_internal_auth).toBe(1);
      expect(data.access_rule.corp_external_auth).toBe(2);
      // watermark nested inside secure_setting — NOT top-level like Drive
      expect(data.secure_setting.watermark.margin_type).toBe(1);
      expect(data.secure_setting.watermark.text).toBe("confidential");
      // enable_readonly_comment visible on read; not writable via doc_set_security
      expect(data.secure_setting.enable_readonly_comment).toBe(true);
      // member list supports all three DocAuth values (1/2/7) + tmp_external_userid branch
      expect(data.doc_member_list).toHaveLength(3);
      expect(data.doc_member_list[0]?.auth).toBe(7);
      expect(data.doc_member_list[1]?.auth).toBe(2);
      expect(data.doc_member_list[2]?.tmp_external_userid).toBe("ext_1");
      expect(data.co_auth_list[0]?.departmentid).toBe(10);
    });
  });

  test("empty doc_member_list + empty co_auth_list accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => emptyLists));
    const res = await call({ docid: "d1" });
    assertMcpSuccess(res, (data: DocGetPermissionResponse) => {
      expect(data.doc_member_list).toEqual([]);
      expect(data.co_auth_list).toEqual([]);
    });
  });

  test("forwards docid", async () => {
    const calls: DocGetPermissionRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonical;
      }),
    );
    await call({ docid: "xyz" });
    expect(calls[0]?.docid).toBe("xyz");
  });
});

describe("doc_get_permission — readOnlyHint", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonical));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_get_permission — U2/U3 zod validation", () => {
  test("U2: missing docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonical));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: empty docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonical));
    expect(inputSchema.safeParse({ docid: "" }).success).toBe(false);
  });

  test("U3: formid rejected (docid-only, no formid)", () => {
    // Zod can't distinguish formid vs docid at field-name level — assert tool
    // only consumes `docid` key and ignores extras.
    const calls: DocGetPermissionRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonical;
      }),
    );
    return call({ docid: "d1", formid: "f1" }).then(() => {
      expect((calls[0] as Record<string, unknown>).formid).toBeUndefined();
    });
  });
});

describe("doc_get_permission — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50440, "not app-own doc");
      }),
    );
    const res = await call({ docid: "d1" });
    assertMcpError(res, 50440);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7742, "odd");
      }),
    );
    const res = await call({ docid: "d1" });
    assertMcpError(res, 7742);
    expect(res.content[0]?.text).toContain("odd");
  });
});
