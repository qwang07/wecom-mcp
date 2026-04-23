import { describe, expect, test } from "bun:test";
import { registerDocManagementTools } from "../../../../src/modules/doc/tools/doc-management-tools";
import { WeComApiError } from "../../../../src/errors";
import type { DocumentApi } from "../../../../src/modules/doc/api/document";
import type {
  DocGetInfoRequest,
  DocGetInfoResponse,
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
import fixture from "../../../fixtures/doc/doc_get_info.success.json";

const canonicalResponse = fixture as DocGetInfoResponse;

function registerAndGet(api: DocumentApi): ToolView {
  const server = makeServer();
  registerDocManagementTools(server, api, stubDocumentCache(), stubFormCache());
  return getRegisteredTool(server, "doc_get_info");
}
const stubApi = (getDocInfo: DocumentApi["getDocInfo"]) => stubDocumentApi({ getDocInfo });

describe("doc_get_info — U1 success", () => {
  test("returns doc_base_info with 5 fields", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "dlc_abc" });
    assertMcpSuccess(res, (data: DocGetInfoResponse) => {
      expect(data.doc_base_info.docid).toBe("dlc_abc123xyz");
      expect(data.doc_base_info.doc_name).toBe("Product Roadmap");
      expect(data.doc_base_info.create_time).toBe(1730476800);
      expect(data.doc_base_info.modify_time).toBe(1730563200);
      expect(data.doc_base_info.doc_type).toBe(3);
    });
  });

  test("forwards docid", async () => {
    const calls: DocGetInfoRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "xyz" });
    expect(calls[0]?.docid).toBe("xyz");
  });
});

describe("doc_get_info — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_get_info — U2/U3 zod input validation", () => {
  test("U2: missing docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: empty docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "" }).success).toBe(false);
  });

  test("U3: docid non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: 123 }).success).toBe(false);
  });
});

describe("doc_get_info — formid is NOT accepted (use doc_get_form_info instead)", () => {
  test("formid as extra input is ignored (not forwarded)", async () => {
    // WeCom doc description mentions forms but endpoint accepts ONLY docid.
    // MCP inputSchema doesn't declare formid so extras are stripped by zod.
    const calls: DocGetInfoRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d", formid: "f" } as unknown as DocGetInfoRequest);
    expect(calls[0]?.docid).toBe("d");
    expect((calls[0] as unknown as { formid?: string }).formid).toBeUndefined();
  });

  test("inputSchema does not declare formid", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    // zod object strips unknown keys by default — parse succeeds but drops formid
    const parsed = inputSchema.safeParse({ docid: "d", formid: "f" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect((parsed.data as { formid?: string }).formid).toBeUndefined();
    }
  });
});

describe("doc_get_info — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50110, "bad");
      }),
    );
    const res = await call({ docid: "d" });
    assertMcpError(res, 50110);
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(2222, "weird");
      }),
    );
    const res = await call({ docid: "d" });
    assertMcpError(res, 2222);
    expect(res.content[0]?.text).toContain("weird");
  });
});
