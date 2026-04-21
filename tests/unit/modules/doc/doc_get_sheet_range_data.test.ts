import { describe, expect, test } from "bun:test";
import { registerDocContentTools } from "../../../../src/modules/doc/tools/doc-content-tools";
import { WeComApiError } from "../../../../src/errors";
import type { ContentApi } from "../../../../src/modules/doc/api/content";
import type {
  DocGetSheetRangeDataRequest,
  DocGetSheetRangeDataResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubContentApi,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/doc_get_sheet_range_data.success.json";

const canonicalResponse = fixture as unknown as DocGetSheetRangeDataResponse;

function registerAndGet(api: ContentApi): ToolView {
  const server = makeServer();
  registerDocContentTools(server, api);
  return getRegisteredTool(server, "doc_get_sheet_range_data");
}
const stubApi = (getSheetRangeData: ContentApi["getSheetRangeData"]) =>
  stubContentApi({ getSheetRangeData });

const goodRequest = (
  overrides: Partial<DocGetSheetRangeDataRequest> = {},
): DocGetSheetRangeDataRequest => ({
  docid: "dlc_sheet",
  sheet_id: "s_main",
  range: "A1:B2",
  ...overrides,
});

describe("doc_get_sheet_range_data — U1 success", () => {
  test("returns GridData with 2x2 rows (text + link cells)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodRequest());
    assertMcpSuccess(res, (data: DocGetSheetRangeDataResponse) => {
      const grid = data.data.result;
      expect(grid.start_row).toBe(0);
      expect(grid.start_column).toBe(0);
      expect(grid.rows).toHaveLength(2);

      // Row 0 col 0: bold "Name" with text_format incl. color
      const cellA1 = grid.rows[0]?.values[0];
      expect((cellA1?.cell_value as { text: string }).text).toBe("Name");
      expect(cellA1?.cell_format?.text_format?.bold).toBe(true);
      expect(cellA1?.cell_format?.text_format?.color?.alpha).toBe(255);

      // Row 1 col 1: link cell
      const cellB2 = grid.rows[1]?.values[1];
      const link = (cellB2?.cell_value as { link: { url: string; text: string } }).link;
      expect(link.url).toContain("work.weixin.qq.com");
      expect(link.text).toBe("WeCom Home");
    });
  });

  test("forwards docid + sheet_id + range", async () => {
    const calls: DocGetSheetRangeDataRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call(goodRequest({ docid: "x", sheet_id: "s", range: "C3:C10" }));
    expect(calls[0]?.docid).toBe("x");
    expect(calls[0]?.sheet_id).toBe("s");
    expect(calls[0]?.range).toBe("C3:C10");
  });
});

describe("doc_get_sheet_range_data — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_get_sheet_range_data — U2/U3 zod input validation", () => {
  test("U2: missing docid / sheet_id / range rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ sheet_id: "s", range: "A1" }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", range: "A1" }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d", sheet_id: "s" }).success).toBe(false);
  });

  test("U3: empty string rejected for each required field", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodRequest({ docid: "" })).success).toBe(false);
    expect(inputSchema.safeParse(goodRequest({ sheet_id: "" })).success).toBe(false);
    expect(inputSchema.safeParse(goodRequest({ range: "" })).success).toBe(false);
  });
});

describe("doc_get_sheet_range_data — A1 notation regex validation", () => {
  test("single cell refs accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    for (const r of ["A1", "Z99", "AA1", "ZZ100"]) {
      expect(inputSchema.safeParse(goodRequest({ range: r })).success).toBe(true);
    }
  });

  test("range refs accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    for (const r of ["A1:B5", "C3:C10", "A1:ZZ1000"]) {
      expect(inputSchema.safeParse(goodRequest({ range: r })).success).toBe(true);
    }
  });

  test("malformed ranges rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    for (const r of [
      "1A", // row before col
      "A", // no row
      "1", // no col
      "A1:", // trailing colon
      ":B5", // leading colon
      "a1", // lowercase
      "A1,B5", // comma instead of colon
    ]) {
      expect(inputSchema.safeParse(goodRequest({ range: r })).success).toBe(false);
    }
  });
});

describe("doc_get_sheet_range_data — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50160, "bad");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 50160);
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(8888, "range out of bounds");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 8888);
    expect(res.content[0]?.text).toContain("range out of bounds");
  });
});
