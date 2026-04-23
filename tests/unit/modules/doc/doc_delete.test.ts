import { describe, expect, test } from "bun:test";
import { registerDocManagementTools } from "../../../../src/modules/doc/tools/doc-management-tools";
import { WeComApiError } from "../../../../src/errors";
import type { DocumentApi } from "../../../../src/modules/doc/api/document";
import type {
  DocDeleteRequest,
  DocDeleteResponse,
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

const canonicalResponse: DocDeleteResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: DocumentApi): ToolView {
  const server = makeServer();
  registerDocManagementTools(server, api, stubDocumentCache(), stubFormCache());
  return getRegisteredTool(server, "doc_delete");
}
const stubApi = (deleteDoc: DocumentApi["deleteDoc"]) => stubDocumentApi({ deleteDoc });

describe("doc_delete — U1 success", () => {
  test("docid variant returns success", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "dlc_abc" });
    assertMcpSuccess(res, (data: DocDeleteResponse) => expect(data.errcode).toBe(0));
  });

  test("formid variant returns success", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ formid: "frm_xyz" });
    assertMcpSuccess(res);
  });

  test("forwards docid without formid leak", async () => {
    const calls: DocDeleteRequest[] = [];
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

describe("doc_delete — destructiveHint annotation", () => {
  test("registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.destructiveHint).toBe(true);
    expect(annotations?.readOnlyHint).toBeUndefined();
  });
});

describe("doc_delete — U2/U3 zod input validation", () => {
  test("U3: docid non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: 123 }).success).toBe(false);
  });

  test("U3: formid non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ formid: 123 }).success).toBe(false);
  });
});

describe("doc_delete — XOR(docid, formid) constraint", () => {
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

describe("doc_delete — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50100, "bad");
      }),
    );
    const res = await call({ docid: "d" });
    assertMcpError(res, 50100);
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(1234, "quirky");
      }),
    );
    const res = await call({ formid: "f" });
    assertMcpError(res, 1234);
    expect(res.content[0]?.text).toContain("quirky");
  });
});
