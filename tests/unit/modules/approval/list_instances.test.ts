import { describe, expect, test } from "bun:test";
import { registerApprovalTools } from "../../../../src/modules/approval/tools/approval-tools";
import { WeComApiError } from "../../../../src/errors";
import type { ApprovalApi } from "../../../../src/modules/approval/api/approval";
import type {
  GetApprovalInfoRequest,
  GetApprovalInfoResponse,
} from "../../../../src/modules/approval/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubApprovalApi,
  type ToolView,
} from "../../support/approval-test-helpers";
import fixture from "../../../fixtures/approval/list_instances.success.json";

const canonicalResponse = fixture as GetApprovalInfoResponse;

// Unix seconds; 30 days window for happy path
const START = 1730000000; // 2024-10-27
const END = START + 30 * 24 * 60 * 60; // +30 days — within 31-day window

function registerAndGet(api: ApprovalApi): ToolView {
  const server = makeServer();
  registerApprovalTools(server, api);
  return getRegisteredTool(server, "approval_list_instances");
}
const stubApi = (getApprovalInfo: ApprovalApi["getApprovalInfo"]) =>
  stubApprovalApi({ getApprovalInfo });

const goodRequest = (overrides: Partial<GetApprovalInfoRequest> = {}): GetApprovalInfoRequest => ({
  starttime: String(START),
  endtime: String(END),
  new_cursor: "",
  size: 100,
  ...overrides,
});

describe("approval_list_instances — U1 success", () => {
  test("returns sp_no_list + new_next_cursor", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodRequest());
    assertMcpSuccess(res, (data: GetApprovalInfoResponse) => {
      expect(data.sp_no_list).toHaveLength(3);
      expect(data.new_next_cursor).toBe("eyJ2IjoxLCJvIjoxMDB9");
    });
  });

  test("forwards full request body", async () => {
    const calls: GetApprovalInfoRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    const req = goodRequest({
      filters: [
        { key: "template_id", value: "tpl" },
        { key: "creator", value: "u-alice" },
      ],
    });
    await call(req);
    expect(calls[0]?.starttime).toBe(String(START));
    expect(calls[0]?.endtime).toBe(String(END));
    expect(calls[0]?.size).toBe(100);
    expect(calls[0]?.filters).toHaveLength(2);
  });
});

describe("approval_list_instances — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("approval_list_instances — U2/U3 zod input validation", () => {
  test("U2: missing starttime rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const { starttime: _, ...rest } = goodRequest();
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U3: starttime not a numeric string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodRequest({ starttime: "abc" })).success).toBe(false);
  });

  test("U3: starttime as number (not string) rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ ...goodRequest(), starttime: START }).success,
    ).toBe(false);
  });

  test("U3: size < 1 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodRequest({ size: 0 })).success).toBe(false);
  });

  test("U3: size > 100 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodRequest({ size: 101 })).success).toBe(false);
  });

  test("U3: size=1 and size=100 accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodRequest({ size: 1 })).success).toBe(true);
    expect(inputSchema.safeParse(goodRequest({ size: 100 })).success).toBe(true);
  });

  test("U3: size non-integer rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodRequest({ size: 10.5 })).success).toBe(false);
  });
});

describe("approval_list_instances — time-span refinement (handler-level)", () => {
  // endtime/starttime are cross-field; MCP inputSchema is ZodRawShape which
  // cannot express top-level superRefines. Enforcement lives in the handler.

  test("endtime <= starttime rejected (endtime < starttime)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(
      goodRequest({ starttime: String(END), endtime: String(START) }),
    );
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("strictly greater");
  });

  test("endtime <= starttime rejected (endtime == starttime)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(
      goodRequest({ starttime: String(START), endtime: String(START) }),
    );
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("strictly greater");
  });

  test("span > 31 days rejected (spec: span must be <= 2_678_400 seconds)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const end32 = START + 32 * 24 * 60 * 60;
    const res = await call(goodRequest({ endtime: String(end32) }));
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("31 days");
  });

  test("span = 31 days exactly accepted (boundary)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const end31 = START + 31 * 24 * 60 * 60;
    const res = await call(goodRequest({ endtime: String(end31) }));
    expect(res.isError).toBeUndefined();
  });

  test("span = 1 second accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodRequest({ endtime: String(START + 1) }));
    expect(res.isError).toBeUndefined();
  });
});

describe("approval_list_instances — ApprovalFilterKey enum", () => {
  test("accepts all 5 canonical keys", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    for (const key of ["template_id", "creator", "department", "sp_status", "record_type"] as const) {
      const parsed = inputSchema.safeParse(
        goodRequest({ filters: [{ key, value: "1" }] }),
      );
      expect(parsed.success).toBe(true);
    }
  });

  test("rejects unknown filter key", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({ filters: [{ key: "unknown_key" as never, value: "x" }] }),
      ).success,
    ).toBe(false);
  });

  test("filter value must be a string (WeCom serializes all values as strings)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          filters: [{ key: "sp_status", value: 1 as never }],
        }),
      ).success,
    ).toBe(false);
  });

  test("multiple department filters allowed (OR semantics per spec)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          filters: [
            { key: "department", value: "1" },
            { key: "department", value: "2" },
            { key: "sp_status", value: "1" },
          ],
        }),
      ).success,
    ).toBe(true);
  });
});

describe("approval_list_instances — G1/G2/G3 cursor pagination", () => {
  test("G1: first page uses new_cursor=\"\"", async () => {
    const calls: GetApprovalInfoRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call(goodRequest({ new_cursor: "" }));
    expect(calls[0]?.new_cursor).toBe("");
  });

  test("G2: subsequent page uses prior new_next_cursor", async () => {
    const calls: GetApprovalInfoRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call(goodRequest({ new_cursor: "eyJ2IjoxLCJvIjoxMDB9" }));
    expect(calls[0]?.new_cursor).toBe("eyJ2IjoxLCJvIjoxMDB9");
  });

  test("G3: last page (response omits new_next_cursor) surfaces cleanly", async () => {
    const lastPageResponse: GetApprovalInfoResponse = {
      errcode: 0,
      errmsg: "ok",
      sp_no_list: ["202511010099"],
    };
    const { call } = registerAndGet(stubApi(async () => lastPageResponse));
    const res = await call(goodRequest({ new_cursor: "some-cursor" }));
    assertMcpSuccess(res, (data: GetApprovalInfoResponse) => {
      expect(data.sp_no_list).toHaveLength(1);
      expect(data.new_next_cursor).toBeUndefined();
    });
  });
});

describe("approval_list_instances — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50070, "bad");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 50070);
  });

  test("U6: catalogued 301112 (range too wide) gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(301112, "range too wide");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 301112);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U6: catalogued 301025 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(301025, "not found");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 301025);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(3333, "weird");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 3333);
    expect(res.content[0]?.text).toContain("weird");
  });
});
