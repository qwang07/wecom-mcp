import { describe, expect, test } from "bun:test";
import { registerSmartsheetTools } from "../../../../src/modules/doc/tools/smartsheet-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SmartsheetApi } from "../../../../src/modules/doc/api/smartsheet";
import type {
  SmartsheetGetFieldGroupsRequest,
  SmartsheetGetFieldGroupsResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSmartsheetApi,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/smartsheet_get_field_groups.success.json";

const canonicalResponse = fixture as SmartsheetGetFieldGroupsResponse;

function registerAndGet(api: SmartsheetApi): ToolView {
  const server = makeServer();
  registerSmartsheetTools(server, api);
  return getRegisteredTool(server, "doc_smartsheet_get_field_groups");
}
const stubApi = (getFieldGroups: SmartsheetApi["getFieldGroups"]) =>
  stubSmartsheetApi({ getFieldGroups });

describe("doc_smartsheet_get_field_groups — U1 success", () => {
  test("returns field_groups[] with total/has_more/next", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpSuccess(res, (data: SmartsheetGetFieldGroupsResponse) => {
      expect(data.field_groups).toHaveLength(2);
      expect(data.total).toBe(2);
      expect(data.has_more).toBe(false);
      expect(data.field_groups[0]?.children).toHaveLength(2);
    });
  });

  test("forwards offset + limit", async () => {
    const calls: SmartsheetGetFieldGroupsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s", offset: 5, limit: 100 });
    expect(calls[0]?.offset).toBe(5);
    expect(calls[0]?.limit).toBe(100);
  });

  test("omits optionals when not provided", async () => {
    const calls: SmartsheetGetFieldGroupsRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d", sheet_id: "s" });
    expect(calls[0]?.offset).toBeUndefined();
    expect(calls[0]?.limit).toBeUndefined();
  });
});

describe("doc_smartsheet_get_field_groups — readOnlyHint", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_smartsheet_get_field_groups — U2/U3 zod validation", () => {
  test("U2: missing required fields rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ sheet_id: "s" }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d" }).success).toBe(false);
  });

  test("U3: offset nonnegative", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", offset: 0 }).success).toBe(true);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", offset: -1 }).success).toBe(
      false,
    );
  });

  test("U3: limit positive int", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", limit: 1 }).success).toBe(true);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", limit: 0 }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", limit: -1 }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s", limit: 1.5 }).success).toBe(
      false,
    );
  });
});

describe("doc_smartsheet_get_field_groups — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50390, "bad");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpError(res, 50390);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7731, "odd");
      }),
    );
    const res = await call({ docid: "d", sheet_id: "s" });
    assertMcpError(res, 7731);
    expect(res.content[0]?.text).toContain("odd");
  });
});
