import { describe, expect, test } from "bun:test";
import { registerDocManagementTools } from "../../../../src/modules/doc/tools/doc-management-tools";
import { WeComApiError } from "../../../../src/errors";
import type { DocumentApi } from "../../../../src/modules/doc/api/document";
import type {
  DocCreateRequest,
  DocCreateResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubDocumentApi,
  stubDocumentCache,
  stubFormCache,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/doc_create.success.json";

const canonicalResponse = fixture as DocCreateResponse;

function registerAndGet(api: DocumentApi): ToolView {
  const server = makeServer();
  registerDocManagementTools(server, api, stubDocumentCache(), stubFormCache());
  return getRegisteredTool(server, "doc_create");
}
const stubApi = (createDoc: DocumentApi["createDoc"]) => stubDocumentApi({ createDoc });

const goodRequest = (overrides: Partial<DocCreateRequest> = {}): DocCreateRequest => ({
  doc_type: 3,
  doc_name: "My Doc",
  ...overrides,
});

describe("doc_create — U1 success", () => {
  test("valid request returns url + docid", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodRequest());
    assertMcpSuccess(res, (data: DocCreateResponse) => {
      expect(data.docid).toBe("dlc_abc123xyz");
      expect(data.url).toContain("doc.weixin.qq.com");
    });
  });

  test("forwards full request body incl. doc_type, doc_name, admin_users", async () => {
    const calls: DocCreateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call(goodRequest({ admin_users: ["u1", "u2"] }));
    expect(calls[0]?.doc_type).toBe(3);
    expect(calls[0]?.doc_name).toBe("My Doc");
    expect(calls[0]?.admin_users).toEqual(["u1", "u2"]);
  });

  test("forwards spaceid + fatherid when both provided", async () => {
    const calls: DocCreateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call(goodRequest({ spaceid: "SP-1", fatherid: "F-1" }));
    expect(calls[0]?.spaceid).toBe("SP-1");
    expect(calls[0]?.fatherid).toBe("F-1");
  });
});

describe("doc_create — no annotation (write tool)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_create — U2/U3 zod input validation", () => {
  test("U2: missing doc_type rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const { doc_type: _, ...rest } = goodRequest();
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U2: missing doc_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const { doc_name: _, ...rest } = goodRequest();
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U3: doc_type outside 3|4|10 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    for (const v of [0, 2, 5, 6, 7, 20]) {
      expect(inputSchema.safeParse(goodRequest({ doc_type: v as never })).success).toBe(false);
    }
  });

  test("U3: doc_type accepts 3 (doc), 4 (spreadsheet), 10 (smartsheet)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    for (const v of [3, 4, 10] as const) {
      expect(inputSchema.safeParse(goodRequest({ doc_type: v })).success).toBe(true);
    }
  });

  test("U3: empty doc_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodRequest({ doc_name: "" })).success).toBe(false);
  });

  test("U3: admin_users non-array rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ ...goodRequest(), admin_users: "u1" }).success,
    ).toBe(false);
  });
});

describe("doc_create — spaceid/fatherid pairing constraint", () => {
  test("both omitted accepted (default location)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodRequest()).success).toBe(true);
  });

  test("both provided accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(goodRequest({ spaceid: "SP", fatherid: "F" })).success,
    ).toBe(true);
  });

  test("only spaceid rejected (handler-level)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodRequest({ spaceid: "SP" }));
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("spaceid");
  });

  test("only fatherid rejected (handler-level)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodRequest({ fatherid: "F" }));
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("fatherid");
  });
});

describe("doc_create — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50080, "bad");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 50080);
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(9999, "weird");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 9999);
    expect(res.content[0]?.text).toContain("weird");
  });
});
