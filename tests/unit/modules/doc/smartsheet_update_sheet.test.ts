import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetUpdateSheetRequest,
  SmartsheetUpdateSheetResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: SmartsheetUpdateSheetResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_update_sheet");
}
const stubApi = (updateSheet: SmartsheetApi["updateSheet"]) =>
  stubSmartsheetApi({ updateSheet });

describe("doc_smartsheet_update_sheet — U1 success", () => {
  test("forwards docid + properties.sheet_id + properties.title", async () => {
    const calls: SmartsheetUpdateSheetRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d1", properties: { sheet_id: "s1", title: "New Title" } });
    expect(calls[0]?.docid).toBe("d1");
    expect(calls[0]?.properties).toEqual({ sheet_id: "s1", title: "New Title" });
  });

  test("title omitted accepted (server may retain old title)", async () => {
    const calls: SmartsheetUpdateSheetRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ docid: "d1", properties: { sheet_id: "s1" } });
    expect(calls[0]?.properties.sheet_id).toBe("s1");
    expect(calls[0]?.properties.title).toBeUndefined();
  });
});

describe("doc_smartsheet_update_sheet — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_smartsheet_update_sheet — U2/U3 zod validation", () => {
  test("U2: missing docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ properties: { sheet_id: "s" } }).success,
    ).toBe(false);
  });

  test("U2: missing properties rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ docid: "d" }).success).toBe(false);
  });

  test("U2: missing properties.sheet_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "d", properties: { title: "T" } }).success,
    ).toBe(false);
  });

  test("U3: empty docid / sheet_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ docid: "", properties: { sheet_id: "s" } }).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({ docid: "d", properties: { sheet_id: "" } }).success,
    ).toBe(false);
  });
});

describe("doc_smartsheet_update_sheet — only `title` modifiable (spec constraint)", () => {
  test("extra keys in properties (e.g. index) stripped — not forwarded", async () => {
    // Spec §4.4 line 3946: "only `title` is modifiable; ignore any `index`
    // field if caller tries to include it". The MCP inputSchema does not
    // declare `index`, so zod strips it on parse; verify the stripped payload
    // doesn't include it.
    const calls: SmartsheetUpdateSheetRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      docid: "d",
      properties: { sheet_id: "s", title: "T", index: 5 },
    } as unknown as SmartsheetUpdateSheetRequest);
    const props = calls[0]?.properties as unknown as Record<string, unknown>;
    expect("index" in props).toBe(false);
    expect(props.sheet_id).toBe("s");
    expect(props.title).toBe("T");
  });
});

describe("doc_smartsheet_update_sheet — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50220, "not found");
      }),
    );
    const res = await call({ docid: "d", properties: { sheet_id: "s", title: "T" } });
    assertMcpError(res, 50220);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7713, "odd");
      }),
    );
    const res = await call({ docid: "d", properties: { sheet_id: "s" } });
    assertMcpError(res, 7713);
    expect(res.content[0]?.text).toContain("odd");
  });

  test("U1 sanity: response errcode=0 surfaces as success", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ docid: "d", properties: { sheet_id: "s" } });
    assertMcpSuccess(res);
  });
});
