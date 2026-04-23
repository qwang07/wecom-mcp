import { describe, expect, test } from "bun:test";
import { registerDocManagementTools } from "../../../../src/modules/doc/tools/doc-management-tools";
import { WeComApiError } from "../../../../src/errors";
import type { DocumentApi } from "../../../../src/modules/doc/api/document";
import type {
  DocShareRequest,
  DocShareResponse,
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

const canonicalResponse: DocShareResponse = {
  errcode: 0,
  errmsg: "ok",
  share_url: "https://doc.weixin.qq.com/doc/dlc_abc?scode=xyz",
};

function registerAndGet(api: DocumentApi): ToolView {
  const server = makeServer();
  registerDocManagementTools(server, api, stubDocumentCache(), stubFormCache());
  return getRegisteredTool(server, "doc_share");
}
const stubApi = (shareDoc: DocumentApi["shareDoc"]) => stubDocumentApi({ shareDoc });

describe("doc_share — U1 success", () => {
  test("docid variant returns share_url (singular)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "dlc_abc" });
    assertMcpSuccess(res, (data: DocShareResponse) => {
      expect(data.share_url).toBe(canonicalResponse.share_url);
    });
  });

  test("formid variant returns share_url", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ formid: "frm_xyz" });
    assertMcpSuccess(res);
  });

  test("forwards docid without formid leak", async () => {
    const calls: DocShareRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d" });
    expect(calls[0]?.docid).toBe("d");
    expect(calls[0]?.formid).toBeUndefined();
  });
});

describe("doc_share — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_share — U3 zod input validation", () => {
  test("U3: docid non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: 123 }).success).toBe(false);
  });

  test("U3: formid non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ formid: 123 }).success).toBe(false);
  });
});

describe("doc_share — XOR(docid, formid) constraint", () => {
  test("both omitted rejected (handler-level)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({});
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/exactly one|docid|formid/i);
  });

  test("both provided rejected (handler-level)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d", formid: "f" });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/exactly one|docid|formid/i);
  });
});

describe("doc_share — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50120, "bad");
      }),
    );
    const res = await call({ docid: "d" });
    assertMcpError(res, 50120);
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(3131, "odd");
      }),
    );
    const res = await call({ formid: "f" });
    assertMcpError(res, 3131);
    expect(res.content[0]?.text).toContain("odd");
  });
});
