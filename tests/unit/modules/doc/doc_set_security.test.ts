import { describe, expect, test } from "bun:test";
import { registerDocPermissionTools } from "../../../../src/modules/doc/tools/permission-tools";
import { WeComApiError } from "../../../../src/errors";
import type { DocPermissionApi } from "../../../../src/modules/doc/api/permission";
import type {
  DocSetSecurityRequest,
  DocSetSecurityResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubDocPermissionApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: DocSetSecurityResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: DocPermissionApi): ToolView {
  const server = makeServer();
  registerDocPermissionTools(server, api);
  return getRegisteredTool(server, "doc_set_security");
}
const stubApi = (setSecurity: DocPermissionApi["setSecurity"]) =>
  stubDocPermissionApi({ setSecurity });

describe("doc_set_security — U1 success", () => {
  test("enable_readonly_copy alone (PATCH partial)", async () => {
    const calls: DocSetSecurityRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    const res = await call({ docid: "d1", enable_readonly_copy: true });
    assertMcpSuccess(res);
    expect(calls[0]?.docid).toBe("d1");
    expect(calls[0]?.enable_readonly_copy).toBe(true);
    expect(calls[0]?.watermark).toBeUndefined();
  });

  test("watermark partial patch — only text", async () => {
    const calls: DocSetSecurityRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    const res = await call({
      docid: "d1",
      watermark: { text: "TOP SECRET" },
    });
    assertMcpSuccess(res);
    expect(calls[0]?.watermark).toEqual({ text: "TOP SECRET" });
    // other watermark sub-fields NOT forwarded
    expect((calls[0]?.watermark as Record<string, unknown>).margin_type).toBeUndefined();
    expect(calls[0]?.enable_readonly_copy).toBeUndefined();
  });

  test("watermark full patch with margin_type=2 + all sub-fields", async () => {
    const calls: DocSetSecurityRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d1",
      watermark: {
        margin_type: 2,
        show_visitor_name: true,
        show_text: true,
        text: "confidential",
      },
    });
    expect(calls[0]?.watermark).toEqual({
      margin_type: 2,
      show_visitor_name: true,
      show_text: true,
      text: "confidential",
    });
  });

  test("docid-only accepted (no-op PATCH)", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d1" });
    assertMcpSuccess(res);
  });
});

describe("doc_set_security — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_set_security — U2/U3 zod validation", () => {
  test("U2: missing docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ enable_readonly_copy: true }).success).toBe(
      false,
    );
  });

  test("U3: empty docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ docid: "" }).success).toBe(false);
  });

  test("U3: watermark.margin_type outside {1,2} rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", watermark: { margin_type: 3 } })
        .success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({ docid: "d", watermark: { margin_type: 0 } })
        .success,
    ).toBe(false);
  });

  test("U3: watermark.margin_type=1 and =2 both accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", watermark: { margin_type: 1 } })
        .success,
    ).toBe(true);
    expect(
      inputSchema.safeParse({ docid: "d", watermark: { margin_type: 2 } })
        .success,
    ).toBe(true);
  });
});

describe("doc_set_security — C1 enable_readonly_comment dropped (UI-only)", () => {
  test("C1: enable_readonly_comment in request NOT forwarded to API body", async () => {
    const calls: DocSetSecurityRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    // Caller attempts to set enable_readonly_comment — MCP layer silently drops
    // (admin-UI only per spec §4.4 line 6020).
    const res = await call({
      docid: "d1",
      enable_readonly_copy: true,
      enable_readonly_comment: true,
    });
    assertMcpSuccess(res);
    expect((calls[0] as Record<string, unknown>).enable_readonly_comment).toBeUndefined();
    // other writable fields still forwarded
    expect(calls[0]?.enable_readonly_copy).toBe(true);
  });
});

describe("doc_set_security — C2 writable fields accepted", () => {
  test("C2: enable_readonly_copy + watermark combined accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      docid: "d1",
      enable_readonly_copy: false,
      watermark: { show_visitor_name: false, text: "" },
    });
    assertMcpSuccess(res);
  });
});

describe("doc_set_security — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50443, "not app-own doc");
      }),
    );
    const res = await call({ docid: "d1", enable_readonly_copy: true });
    assertMcpError(res, 50443);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7745, "odd");
      }),
    );
    const res = await call({ docid: "d1", enable_readonly_copy: true });
    assertMcpError(res, 7745);
    expect(res.content[0]?.text).toContain("odd");
  });
});
