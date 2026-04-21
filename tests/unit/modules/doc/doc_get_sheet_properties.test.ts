import { describe, expect, test } from "bun:test";
import { registerDocContentTools } from "../../../../src/modules/doc/tools/doc-content-tools";
import { WeComApiError } from "../../../../src/errors";
import type { ContentApi } from "../../../../src/modules/doc/api/content";
import type {
  DocGetSheetPropertiesRequest,
  DocGetSheetPropertiesResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubContentApi,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/doc_get_sheet_properties.success.json";

const canonicalResponse = fixture as DocGetSheetPropertiesResponse;

function registerAndGet(api: ContentApi): ToolView {
  const server = makeServer();
  registerDocContentTools(server, api);
  return getRegisteredTool(server, "doc_get_sheet_properties");
}
const stubApi = (getSheetProperties: ContentApi["getSheetProperties"]) =>
  stubContentApi({ getSheetProperties });

describe("doc_get_sheet_properties — U1 success", () => {
  test("returns properties[] with sheet tabs", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "dlc_sheet" });
    assertMcpSuccess(res, (data: DocGetSheetPropertiesResponse) => {
      expect(data.properties).toHaveLength(2);
      expect(data.properties[0]?.sheet_id).toBe("s_main");
      expect(data.properties[0]?.row_count).toBe(100);
      expect(data.properties[0]?.column_count).toBe(26);
      expect(data.properties[1]?.title).toBe("数据");
    });
  });

  test("forwards docid", async () => {
    const calls: DocGetSheetPropertiesRequest[] = [];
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

describe("doc_get_sheet_properties — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_get_sheet_properties — U2/U3 zod input validation", () => {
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

describe("doc_get_sheet_properties — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50150, "bad");
      }),
    );
    const res = await call({ docid: "d" });
    assertMcpError(res, 50150);
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(9000, "odd");
      }),
    );
    const res = await call({ docid: "d" });
    assertMcpError(res, 9000);
    expect(res.content[0]?.text).toContain("odd");
  });
});
