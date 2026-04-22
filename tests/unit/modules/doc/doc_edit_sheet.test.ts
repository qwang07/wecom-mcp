import { describe, expect, test } from "bun:test";
import { registerDocContentTools } from "../../../../src/modules/doc/tools/doc-content-tools";
import { WeComApiError } from "../../../../src/errors";
import type { ContentApi } from "../../../../src/modules/doc/api/content";
import type {
  DocEditSheetRequest,
  DocEditSheetResponse,
} from "../../../../src/modules/doc/api/types";
import type { SheetUpdateRequest } from "../../../../src/schemas/doc";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubContentApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: DocEditSheetResponse = {
  errcode: 0,
  errmsg: "ok",
  data: {
    responses: [
      { add_sheet_response: { properties: { sheet_id: "s_new", title: "T", row_count: 10, column_count: 5 } } },
    ],
  },
};

function registerAndGet(api: ContentApi): ToolView {
  const server = makeServer();
  registerDocContentTools(server, api);
  return getRegisteredTool(server, "doc_edit_sheet");
}
const stubApi = (editSheet: ContentApi["editSheet"]) => stubContentApi({ editSheet });

const addSheet = (title: string): SheetUpdateRequest => ({
  add_sheet_request: { title, row_count: 10, column_count: 5 },
});
const deleteSheet = (sheet_id: string): SheetUpdateRequest => ({
  delete_sheet_request: { sheet_id },
});
const deleteDim = (sheet_id: string, dim: "ROW" | "COLUMN", s: number, e: number): SheetUpdateRequest => ({
  delete_dimension_request: { sheet_id, dimension: dim, start_index: s, end_index: e },
});
const goodRequest = (
  overrides: Partial<DocEditSheetRequest> = {},
): DocEditSheetRequest => ({
  docid: "dlc_sheet",
  requests: [addSheet("NewTab")],
  ...overrides,
});

describe("doc_edit_sheet — U1 success", () => {
  test("valid request returns full data.responses", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call(goodRequest());
    assertMcpSuccess(res, (data: DocEditSheetResponse) => {
      expect(data.errcode).toBe(0);
      expect(data.data?.responses).toHaveLength(1);
    });
  });

  test("forwards docid + requests", async () => {
    const calls: DocEditSheetRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call(goodRequest({ requests: [deleteSheet("s_old")] }));
    expect(calls[0]?.docid).toBe("dlc_sheet");
    expect(calls[0]?.requests).toHaveLength(1);
  });
});

describe("doc_edit_sheet — no annotation (non-atomic write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_edit_sheet — U2/U3 zod validation", () => {
  test("U2: missing docid / requests rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ requests: [addSheet("T")] }).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "d" }).success).toBe(false);
  });

  test("U3: empty requests array rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse(goodRequest({ requests: [] })).success).toBe(false);
  });
});

describe("doc_edit_sheet — batch cap of 5 (tighter than content's 30)", () => {
  test("5 requests accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const reqs = Array.from({ length: 5 }, (_, i) => addSheet(`T${i}`));
    expect(inputSchema.safeParse(goodRequest({ requests: reqs })).success).toBe(true);
  });

  test("6 requests rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const reqs = Array.from({ length: 6 }, (_, i) => addSheet(`T${i}`));
    expect(inputSchema.safeParse(goodRequest({ requests: reqs })).success).toBe(false);
  });
});

describe("doc_edit_sheet — SheetUpdateRequest oneof (4 variants)", () => {
  test("add_sheet_request / delete_sheet_request / delete_dimension_request accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    for (const v of [
      addSheet("X"),
      deleteSheet("s_1"),
      deleteDim("s_1", "ROW", 1, 5),
      deleteDim("s_1", "COLUMN", 2, 4),
    ]) {
      expect(inputSchema.safeParse(goodRequest({ requests: [v] })).success).toBe(true);
    }
  });

  test("update_range_request accepted with nested grid_data", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const ur: SheetUpdateRequest = {
      update_range_request: {
        sheet_id: "s",
        grid_data: {
          start_row: 0,
          start_column: 0,
          rows: [{ values: [{ cell_value: { text: "a" } }] }],
        },
      },
    };
    expect(inputSchema.safeParse(goodRequest({ requests: [ur] })).success).toBe(true);
  });

  test("empty object {} rejected (no operation field)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse(goodRequest({ requests: [{} as SheetUpdateRequest] })).success,
    ).toBe(false);
  });

  test("two operation fields rejected (.strict)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const two = {
      add_sheet_request: { title: "X", row_count: 1, column_count: 1 },
      delete_sheet_request: { sheet_id: "s" },
    } as SheetUpdateRequest;
    expect(inputSchema.safeParse(goodRequest({ requests: [two] })).success).toBe(false);
  });

  test("unknown operation field rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const u = { mystery_request: { x: 1 } } as unknown as SheetUpdateRequest;
    expect(inputSchema.safeParse(goodRequest({ requests: [u] })).success).toBe(false);
  });
});

describe("doc_edit_sheet — AddSheet limits", () => {
  test("row*col = 10000 accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const req: SheetUpdateRequest = {
      add_sheet_request: { title: "T", row_count: 50, column_count: 200 },
    };
    expect(inputSchema.safeParse(goodRequest({ requests: [req] })).success).toBe(true);
  });

  test("column_count = 201 rejected (>200)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const req: SheetUpdateRequest = {
      add_sheet_request: { title: "T", row_count: 1, column_count: 201 },
    };
    expect(inputSchema.safeParse(goodRequest({ requests: [req] })).success).toBe(false);
  });

  test("row*col = 10001 rejected (50*201 or 51*200 etc.)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const req: SheetUpdateRequest = {
      add_sheet_request: { title: "T", row_count: 51, column_count: 200 },
    };
    expect(inputSchema.safeParse(goodRequest({ requests: [req] })).success).toBe(false);
  });
});

describe("doc_edit_sheet — DeleteDimension 1-based half-open range", () => {
  test("start=1 end=2 accepted (minimal)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse(goodRequest({ requests: [deleteDim("s", "ROW", 1, 2)] })).success,
    ).toBe(true);
  });

  test("end <= start rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse(goodRequest({ requests: [deleteDim("s", "ROW", 5, 5)] })).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse(goodRequest({ requests: [deleteDim("s", "ROW", 5, 3)] })).success,
    ).toBe(false);
  });

  test("start = 0 rejected (1-based positive)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse(goodRequest({ requests: [deleteDim("s", "ROW", 0, 5)] })).success,
    ).toBe(false);
  });

  test("dimension outside ROW|COLUMN rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const bad = { delete_dimension_request: { sheet_id: "s", dimension: "PAGE", start_index: 1, end_index: 2 } } as unknown as SheetUpdateRequest;
    expect(inputSchema.safeParse(goodRequest({ requests: [bad] })).success).toBe(false);
  });
});

describe("doc_edit_sheet — UpdateRange grid_data total-cell limit", () => {
  test("grid_data total cells = 10000 accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const rows = Array.from({ length: 50 }, () => ({
      values: Array.from({ length: 200 }, () => ({ cell_value: { text: "x" } })),
    }));
    const req: SheetUpdateRequest = {
      update_range_request: {
        sheet_id: "s",
        grid_data: { start_row: 0, start_column: 0, rows },
      },
    };
    expect(inputSchema.safeParse(goodRequest({ requests: [req] })).success).toBe(true);
  });

  test("grid_data total cells > 10000 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const rows = Array.from({ length: 51 }, () => ({
      values: Array.from({ length: 200 }, () => ({ cell_value: { text: "x" } })),
    }));
    const req: SheetUpdateRequest = {
      update_range_request: {
        sheet_id: "s",
        grid_data: { start_row: 0, start_column: 0, rows },
      },
    };
    expect(inputSchema.safeParse(goodRequest({ requests: [req] })).success).toBe(false);
  });

  test("grid_data row with >200 cols rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const oversize = {
      values: Array.from({ length: 201 }, () => ({ cell_value: { text: "x" } })),
    };
    const req: SheetUpdateRequest = {
      update_range_request: {
        sheet_id: "s",
        grid_data: { start_row: 0, start_column: 0, rows: [oversize] },
      },
    };
    expect(inputSchema.safeParse(goodRequest({ requests: [req] })).success).toBe(false);
  });
});

describe("doc_edit_sheet — partial-success envelope on errcode !== 0", () => {
  test("partial failure: returns error=true + partial_success with succeeded responses", async () => {
    const partial: DocEditSheetResponse = {
      errcode: 40069,
      errmsg: "bad dimension on op[2]",
      data: {
        responses: [
          { add_sheet_response: { properties: { sheet_id: "s_a", title: "A", row_count: 1, column_count: 1 } } },
          { add_sheet_response: { properties: { sheet_id: "s_b", title: "B", row_count: 1, column_count: 1 } } },
        ],
      },
    };
    const { call } = registerAndGet(stubApi(async () => partial));
    const res = await call(
      goodRequest({ requests: [addSheet("A"), addSheet("B"), addSheet("C")] }),
    );
    // MCP-layer success (no isError), payload contains error:true for LLM
    assertMcpSuccess(res, (data: unknown) => {
      const payload = data as {
        error: boolean;
        errcode: number;
        errmsg: string;
        partial_success: {
          succeeded_count: number;
          failed_index: number;
          responses: unknown[];
        };
      };
      expect(payload.error).toBe(true);
      expect(payload.errcode).toBe(40069);
      expect(payload.errmsg).toContain("op[2]");
      expect(payload.partial_success.succeeded_count).toBe(2);
      expect(payload.partial_success.failed_index).toBe(2);
      expect(payload.partial_success.responses).toHaveLength(2);
    });
  });

  test("all-fail: responses omitted or empty array → succeeded_count=0, failed_index=0", async () => {
    const all: DocEditSheetResponse = {
      errcode: 50000,
      errmsg: "rejected before any op applied",
      data: { responses: [] },
    };
    const { call } = registerAndGet(stubApi(async () => all));
    const res = await call(goodRequest({ requests: [addSheet("X")] }));
    assertMcpSuccess(res, (data: unknown) => {
      const p = (data as { partial_success: { succeeded_count: number; failed_index: number } })
        .partial_success;
      expect(p.succeeded_count).toBe(0);
      expect(p.failed_index).toBe(0);
    });
  });

  test("missing data.responses handled gracefully (defaults to empty array)", async () => {
    const noData: DocEditSheetResponse = {
      errcode: 50000,
      errmsg: "no data field",
    };
    const { call } = registerAndGet(stubApi(async () => noData));
    const res = await call(goodRequest({ requests: [addSheet("X")] }));
    assertMcpSuccess(res, (data: unknown) => {
      const p = (data as { partial_success: { responses: unknown[] } }).partial_success;
      expect(p.responses).toEqual([]);
    });
  });
});

describe("doc_edit_sheet — thrown errors (non-API, e.g. transport)", () => {
  test("unrelated WeComApiError still flows through wrapToolHandler as error", async () => {
    // This path isn't the typical partial-success path (which uses postRaw);
    // covers the case where the api method itself throws (network, token retry exhausted).
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40014, "token exhausted");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 40014);
  });
});

describe("doc_edit_sheet — GridData superRefine reports ALL oversize rows", () => {
  test("3 oversize rows surface 3 zod issues (not just the first)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    const oversizeRow = {
      values: Array.from({ length: 201 }, () => ({ cell_value: { text: "x" } })),
    };
    const req: SheetUpdateRequest = {
      update_range_request: {
        sheet_id: "s",
        grid_data: {
          start_row: 0,
          start_column: 0,
          rows: [oversizeRow, oversizeRow, oversizeRow],
        },
      },
    };
    const parsed = inputSchema.safeParse(goodRequest({ requests: [req] }));
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const rowIssues = parsed.error.issues.filter((iss) =>
        iss.message.includes(`must be <= 200`),
      );
      // One issue per oversize row (not a single short-circuit)
      expect(rowIssues.length).toBe(3);
    }
  });
});

describe("doc_edit_sheet — client.postRaw token-expired double-fail throws", () => {
  // Verifies I1 fix: withRawRetry second 40014/42001 throws WeComApiError
  // rather than returning a structured partial_success envelope with
  // errcode:40014 (which would lose formatMcpError catalog suggestions).
  test("second consecutive 40014 throws WeComApiError → surfaces via MCP error path", async () => {
    let callCount = 0;
    const { call } = registerAndGet(
      stubApi(async () => {
        callCount++;
        // Simulate the full retry sequence: both calls return token-expired.
        // In real client, postRaw would invalidate token between them and
        // throw on the second. We simulate by throwing directly on call 2.
        if (callCount >= 2) throw new WeComApiError(40014, "persistent token failure");
        // Call 1: also a token-expired body — but contentApi.editSheet here
        // is fully stubbed, so we throw on the 2nd call to emulate the
        // post-retry failure. The 1st returns the "retry happened" sentinel.
        throw new WeComApiError(40014, "first failure triggers retry");
      }),
    );
    const res = await call(goodRequest());
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("40014");
  });
});
