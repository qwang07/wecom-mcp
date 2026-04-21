import { describe, expect, test } from "bun:test";
import { registerApprovalTools } from "../../../../src/modules/approval/tools/approval-tools";
import { WeComApiError } from "../../../../src/errors";
import type { ApprovalApi } from "../../../../src/modules/approval/api/approval";
import type {
  ApplyEventRequest,
  ApplyEventResponse,
} from "../../../../src/modules/approval/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubApprovalApi,
  type ToolView,
} from "../../support/approval-test-helpers";
import fixture from "../../../fixtures/approval/apply_event.success.json";

const canonicalResponse = fixture as ApplyEventResponse;

// Asia/Shanghai 2025-11-01 00:00 = 1761926400 (UTC 2025-10-31 16:00)
//                2025-11-01 12:00 = 1761969600 (UTC 2025-11-01 04:00)
const TS_AM = 1761926400;
const TS_PM = 1761969600;
const TS_UNALIGNED = 1761930000; // 01:00 Asia/Shanghai — unaligned

function registerAndGet(api: ApprovalApi): ToolView {
  const server = makeServer();
  registerApprovalTools(server, api);
  return getRegisteredTool(server, "approval_apply_event");
}
const stubApi = (applyEvent: ApprovalApi["applyEvent"]) => stubApprovalApi({ applyEvent });

const goodRequest = (overrides: Partial<ApplyEventRequest> = {}): ApplyEventRequest => ({
  creator_userid: "u-alice",
  template_id: "tpl-1",
  use_template_approver: 1,
  apply_data: {
    contents: [
      { control: "Text", id: "Text-01", value: { text: "hello" } } as never,
    ],
  },
  summary_list: [{ summary_info: [{ text: "请假一天", lang: "zh_CN" }] }],
  ...overrides,
} as ApplyEventRequest);

describe("approval_apply_event — U1 success", () => {
  test("valid request returns sp_no", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodRequest());
    assertMcpSuccess(res, (data: ApplyEventResponse) => {
      expect(data.sp_no).toBe("202511010001");
    });
  });

  test("forwards full request body", async () => {
    const calls: ApplyEventRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    const req = goodRequest();
    await call(req);
    expect(calls[0]?.creator_userid).toBe("u-alice");
    expect(calls[0]?.template_id).toBe("tpl-1");
    expect(calls[0]?.apply_data.contents).toHaveLength(1);
  });
});

describe("approval_apply_event — no annotation (write tool)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("approval_apply_event — U2/U3 zod input validation", () => {
  test("U2: missing creator_userid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const { creator_userid: _, ...rest } = goodRequest();
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U3: empty template_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodRequest({ template_id: "" })).success).toBe(false);
  });

  test("U3: use_template_approver must be 0 or 1", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const req = goodRequest();
    expect(
      inputSchema.safeParse({ ...req, use_template_approver: 2 }).success,
    ).toBe(false);
  });
});

describe("approval_apply_event — Forbidden controls in apply_data.contents", () => {
  test("Tips rejected (server-filled)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const req = goodRequest({
      apply_data: {
        contents: [
          {
            control: "Tips",
            id: "Tips-01",
            value: { new_tips: { tips_content: [] } },
          } as never,
        ],
      },
    });
    expect(inputSchema.safeParse(req).success).toBe(false);
  });

  test("Formula rejected (server-computed)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const req = goodRequest({
      apply_data: {
        contents: [
          {
            control: "Formula",
            id: "Formula-01",
            value: { formula: { value: "42" } },
          } as never,
        ],
      },
    });
    expect(inputSchema.safeParse(req).success).toBe(false);
  });

  test("PunchCorrection rejected (read-only)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const req = goodRequest({
      apply_data: {
        contents: [
          {
            control: "PunchCorrection",
            id: "PC-01",
            value: {
              punch_correction: {
                state: "s",
                time: TS_AM,
                version: 1,
                daymonthyear: TS_AM,
              },
            },
          } as never,
        ],
      },
    });
    expect(inputSchema.safeParse(req).success).toBe(false);
  });
});

describe("approval_apply_event — summary_list constraints", () => {
  test("empty summary_list rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodRequest({ summary_list: [] })).success).toBe(false);
  });

  test("> 3 rows rejected (max 3)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const rows = Array.from({ length: 4 }, (_, i) => ({
      summary_info: [{ text: `row${i}`, lang: "zh_CN" as const }],
    }));
    expect(inputSchema.safeParse(goodRequest({ summary_list: rows })).success).toBe(false);
  });

  test("text > 20 chars rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          summary_list: [{ summary_info: [{ text: "x".repeat(21), lang: "zh_CN" }] }],
        }),
      ).success,
    ).toBe(false);
  });

  test("text = 20 chars accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          summary_list: [{ summary_info: [{ text: "x".repeat(20), lang: "zh_CN" }] }],
        }),
      ).success,
    ).toBe(true);
  });

  test("3 rows accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          summary_list: [
            { summary_info: [{ text: "a", lang: "zh_CN" }] },
            { summary_info: [{ text: "b", lang: "zh_CN" }] },
            { summary_info: [{ text: "c", lang: "zh_CN" }] },
          ],
        }),
      ).success,
    ).toBe(true);
  });
});

describe("approval_apply_event — process + use_template_approver coupling", () => {
  test("use_template_approver=0 without process rejected by handler", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodRequest({ use_template_approver: 0 }));
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("process");
  });

  test("use_template_approver=1 without process accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodRequest({ use_template_approver: 1 }));
    assertMcpSuccess(res, (data: ApplyEventResponse) => {
      expect(data.sp_no).toBe("202511010001");
    });
  });

  test("use_template_approver=0 with process accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(
      goodRequest({
        use_template_approver: 0,
        process: { node_list: [{ type: 1, apv_rel: 2, userid: ["u-approver"] }] },
      }),
    );
    assertMcpSuccess(res, (data: ApplyEventResponse) => {
      expect(data.sp_no).toBe("202511010001");
    });
  });
});

describe("approval_apply_event — T1/T2 halfday alignment", () => {
  test("T1: Attendance halfday with aligned 00:00 / 12:00 Shanghai accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const req = goodRequest({
      apply_data: {
        contents: [
          {
            control: "Attendance",
            id: "Att-01",
            value: {
              attendance: {
                date_range: {
                  type: "halfday",
                  new_begin: TS_AM,
                  new_end: TS_PM,
                  new_duration: 43200,
                },
                type: 3,
              },
            },
          } as never,
        ],
      },
    });
    expect(inputSchema.safeParse(req).success).toBe(true);
  });

  test("T2: Attendance halfday with unaligned 01:00 Shanghai rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const req = goodRequest({
      apply_data: {
        contents: [
          {
            control: "Attendance",
            id: "Att-01",
            value: {
              attendance: {
                date_range: {
                  type: "halfday",
                  new_begin: TS_UNALIGNED,
                  new_end: TS_PM,
                  new_duration: 43200,
                },
                type: 3,
              },
            },
          } as never,
        ],
      },
    });
    expect(inputSchema.safeParse(req).success).toBe(false);
  });

  test("Attendance hour (not halfday) skips alignment check", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const req = goodRequest({
      apply_data: {
        contents: [
          {
            control: "Attendance",
            id: "Att-01",
            value: {
              attendance: {
                date_range: {
                  type: "hour",
                  new_begin: TS_UNALIGNED,
                  new_end: TS_UNALIGNED + 3600,
                  new_duration: 3600,
                },
                type: 3,
              },
            },
          } as never,
        ],
      },
    });
    expect(inputSchema.safeParse(req).success).toBe(true);
  });

  test("Vacation halfday with unaligned begin rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const req = goodRequest({
      apply_data: {
        contents: [
          {
            control: "Vacation",
            id: "Vac-01",
            value: {
              vacation: {
                selector: { type: "single", options: [{ key: "1" }] },
                attendance: {
                  date_range: {
                    type: "halfday",
                    new_begin: TS_UNALIGNED,
                    new_end: TS_PM,
                    new_duration: 43200,
                  },
                  type: 1,
                },
              },
            },
          } as never,
        ],
      },
    });
    expect(inputSchema.safeParse(req).success).toBe(false);
  });
});

describe("approval_apply_event — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50050, "bad");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 50050);
  });

  test("U6: catalogued 301056 (approval app disabled) gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(301056, "not active");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 301056);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U6: catalogued 301079 (form value invalid) gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(301079, "form value");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 301079);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(5555, "weird");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 5555);
    expect(res.content[0]?.text).toContain("weird");
  });
});
