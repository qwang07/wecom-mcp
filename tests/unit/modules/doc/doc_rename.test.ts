import { describe, expect, test } from "bun:test";
import { registerDocManagementTools } from "../../../../src/modules/doc/tools/doc-management-tools";
import { WeComApiError } from "../../../../src/errors";
import type { DocumentApi } from "../../../../src/modules/doc/api/document";
import type {
  DocRenameRequest,
  DocRenameResponse,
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

const canonicalResponse: DocRenameResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: DocumentApi): ToolView {
  const server = makeServer();
  registerDocManagementTools(server, api, stubDocumentCache(), stubFormCache());
  return getRegisteredTool(server, "doc_rename");
}
const stubApi = (renameDoc: DocumentApi["renameDoc"]) => stubDocumentApi({ renameDoc });

describe("doc_rename — U1 success", () => {
  test("docid variant returns success", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "dlc_abc", new_name: "Renamed" });
    assertMcpSuccess(res, (data: DocRenameResponse) => {
      expect(data.errcode).toBe(0);
    });
  });

  test("formid variant returns success", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ formid: "frm_xyz", new_name: "Renamed Form" });
    assertMcpSuccess(res);
  });

  test("forwards docid + new_name to api", async () => {
    const calls: DocRenameRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "dlc_id", new_name: "New Title" });
    expect(calls[0]?.docid).toBe("dlc_id");
    expect(calls[0]?.new_name).toBe("New Title");
    expect(calls[0]?.formid).toBeUndefined();
  });

  test("forwards formid + new_name to api (no docid leak)", async () => {
    const calls: DocRenameRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ formid: "frm_id", new_name: "New Form Name" });
    expect(calls[0]?.formid).toBe("frm_id");
    expect(calls[0]?.docid).toBeUndefined();
  });
});

describe("doc_rename — no annotation (write tool)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_rename — U2/U3 zod input validation", () => {
  test("U2: missing new_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "d" }).success).toBe(false);
  });

  test("U3: empty new_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "d", new_name: "" }).success).toBe(false);
  });

  test("U3: docid non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: 123, new_name: "n" }).success).toBe(false);
  });
});

describe("doc_rename — XOR(docid, formid) constraint", () => {
  test("both omitted rejected (handler-level)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ new_name: "x" });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/exactly one|docid|formid/i);
  });

  test("both provided rejected (handler-level)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d", formid: "f", new_name: "x" });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/exactly one|docid|formid/i);
  });
});

describe("doc_rename — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50090, "bad");
      }),
    );
    const res = await call({ docid: "d", new_name: "x" });
    assertMcpError(res, 50090);
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(4321, "weird");
      }),
    );
    const res = await call({ formid: "f", new_name: "x" });
    assertMcpError(res, 4321);
    expect(res.content[0]?.text).toContain("weird");
  });
});
