import { describe, expect, test } from "bun:test";
import { registerApprovalTools } from "../../../../src/modules/approval/tools/approval-tools";
import { WeComApiError } from "../../../../src/errors";
import type { ApprovalApi } from "../../../../src/modules/approval/api/approval";
import type {
  GetApprovalDetailRequest,
  GetApprovalDetailResponse,
} from "../../../../src/modules/approval/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubApprovalApi,
  type ToolView,
} from "../../support/approval-test-helpers";
import fixture from "../../../fixtures/approval/get_detail.success.json";

const canonicalResponse = fixture as unknown as GetApprovalDetailResponse;

function registerAndGet(api: ApprovalApi): ToolView {
  const server = makeServer();
  registerApprovalTools(server, api);
  return getRegisteredTool(server, "approval_get_detail");
}
const stubApi = (getApprovalDetail: ApprovalApi["getApprovalDetail"]) =>
  stubApprovalApi({ getApprovalDetail });

describe("approval_get_detail — U1 success", () => {
  test("valid sp_no returns ApprovalDetail info", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "202511010001" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      expect(data.info.sp_no).toBe("202511010001");
      expect(data.info.sp_status).toBe(2);
    });
  });

  test("forwards sp_no to api.getApprovalDetail", async () => {
    const calls: GetApprovalDetailRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ sp_no: "SP-XYZ" });
    expect(calls[0]?.sp_no).toBe("SP-XYZ");
  });
});

describe("approval_get_detail — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("approval_get_detail — U2/U3 zod input validation", () => {
  test("U2: missing sp_no rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: empty sp_no rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ sp_no: "" }).success).toBe(false);
  });

  test("U3: sp_no non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ sp_no: 123 }).success).toBe(false);
  });
});

describe("approval_get_detail — 18 ControlInstance variants pass through", () => {
  test("Text / Textarea / PhoneNumber (TextValue)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      const byId = indexById(data.info.apply_data.contents);
      expect((byId["Text-01"]?.value as { text: string }).text).toBe("Alice");
      expect((byId["Textarea-01"]?.value as { text: string }).text).toContain("申请休假");
      expect((byId["PhoneNumber-01"]?.value as { text: string }).text).toBe("13800000000");
    });
  });

  test("Number / Money", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      const byId = indexById(data.info.apply_data.contents);
      expect((byId["Number-01"]?.value as { new_number: string }).new_number).toBe("3");
      expect((byId["Money-01"]?.value as { new_money: string }).new_money).toBe("1000.00");
    });
  });

  test("Date / DateRange", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      const byId = indexById(data.info.apply_data.contents);
      expect((byId["Date-01"]?.value as { type: string }).type).toBe("day");
      expect((byId["DateRange-01"]?.value as { date_range: { new_duration: number } }).date_range.new_duration).toBe(3600);
    });
  });

  test("Selector with LangText[] option value (read-side shape)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      const sel = indexById(data.info.apply_data.contents)["Selector-01"];
      const options = (sel?.value as { selector: { options: Array<{ value: Array<{ text: string }> }> } }).selector.options;
      expect(Array.isArray(options[0]?.value)).toBe(true);
      expect(options[0]?.value[0]?.text).toBe("年假");
    });
  });

  test("Contact — members variant AND departments variant", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      const byId = indexById(data.info.apply_data.contents);
      const members = (byId["Contact-01"]?.value as { members: Array<{ userid: string }> }).members;
      expect(members[0]?.userid).toBe("u-bob");
      // departments — Contact mode=department uses openapi_id (NOT departmentid)
      const depts = (byId["Contact-02"]?.value as { departments: Array<{ openapi_id: string }> }).departments;
      expect(depts[0]?.openapi_id).toBe("1");
    });
  });

  test("Tips with new_tips wrapper (instance shape, NOT config.tips)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      const tips = indexById(data.info.apply_data.contents)["Tips-01"];
      expect(
        (tips?.value as { new_tips: { tips_content: unknown[] } }).new_tips.tips_content.length,
      ).toBeGreaterThan(0);
    });
  });

  test("File / Table (recursive) / Location", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      const byId = indexById(data.info.apply_data.contents);
      expect((byId["File-01"]?.value as { files: Array<{ file_id: string }> }).files[0]?.file_id).toBe("media-1");
      const tbl = byId["Table-01"]?.value as { children: Array<{ list: Array<{ id: string }> }> };
      expect(tbl.children[0]?.list[0]?.id).toBe("Text-02");
      expect((byId["Location-01"]?.value as { location: { title: string } }).location.title).toBe("天安门");
    });
  });

  test("Vacation (nested attendance) / Attendance / PunchCorrection", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      const byId = indexById(data.info.apply_data.contents);
      const vac = byId["Vacation-01"]?.value as { vacation: { attendance: { type: number } } };
      expect(vac.vacation.attendance.type).toBe(1);
      const att = byId["Attendance-01"]?.value as { attendance: { type: number } };
      expect(att.attendance.type).toBe(3);
      const pc = byId["PC-01"]?.value as { punch_correction: { state: string } };
      expect(pc.punch_correction.state).toBe("上班-未打卡");
    });
  });

  test("RelatedApproval / Formula / BankAccount", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      const byId = indexById(data.info.apply_data.contents);
      const ra = byId["RelatedApproval-01"]?.value as { related_approval: Array<{ sp_no: string }> };
      expect(ra.related_approval[0]?.sp_no).toBe("202510300001");
      expect((byId["Formula-01"]?.value as { formula: { value: string } }).formula.value).toBe("1000.00");
      const bank = byId["BankAccount-01"]?.value as { bank_account: { account_type: number; bank: { bank_alias: string } } };
      expect(bank.bank_account.account_type).toBe(2);
      expect(bank.bank_account.bank.bank_alias).toBe("工商银行");
    });
  });
});

describe("approval_get_detail — applyer vs batch_applyer (mutually exclusive)", () => {
  test("applyer variant surfaces as-is (no mutex error)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      expect(data.info.applyer?.userid).toBe("u-alice");
      expect(data.info.batch_applyer).toBeUndefined();
    });
  });

  test("batch_applyer variant surfaces as-is (no mutex error)", async () => {
    const batchResponse = {
      ...canonicalResponse,
      info: {
        ...canonicalResponse.info,
        applyer: undefined,
        batch_applyer: { userid: "u-batch" },
      },
    };
    const { call } = registerAndGet(stubApi(async () => batchResponse as GetApprovalDetailResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      expect(data.info.applyer).toBeUndefined();
      expect(data.info.batch_applyer?.userid).toBe("u-batch");
    });
  });
});

describe("approval_get_detail — sp_record[] + process_list.node_list[]", () => {
  test("sp_record approver details surface", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      expect(data.info.sp_record).toHaveLength(1);
      const rec = data.info.sp_record[0];
      expect(rec?.sp_status).toBe(2);
      expect(rec?.approverattr).toBe(1);
      expect(rec?.details[0]?.approver.userid).toBe("u-boss");
      // Note: legacy sp_record uses media_id (singular), not media_ids
      expect(Array.isArray(rec?.details[0]?.media_id)).toBe(true);
    });
  });

  test("process_list node_list sub_node_list surfaces with media_ids (plural)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data: GetApprovalDetailResponse) => {
      const nodes = data.info.process_list?.node_list ?? [];
      expect(nodes).toHaveLength(1);
      const sub = nodes[0]?.sub_node_list[0];
      expect(sub?.userid).toBe("u-boss");
      expect(sub?.sp_yj).toBe(2);
      // Note: process_list uses media_ids (plural)
      expect(Array.isArray(sub?.media_ids)).toBe(true);
    });
  });
});

describe("approval_get_detail — E1/E2 forward compat", () => {
  test("E1: unknown control type passes through uncoerced", async () => {
    const futureResponse = {
      errcode: 0,
      errmsg: "ok",
      info: {
        ...canonicalResponse.info,
        apply_data: {
          contents: [
            {
              control: "FutureControl",
              id: "FC-01",
              title: [{ text: "x", lang: "zh_CN" }],
              value: { future_shape: { a: 1 } },
            },
          ],
        },
      },
    };
    const { call } = registerAndGet(
      stubApi(async () => futureResponse as unknown as GetApprovalDetailResponse),
    );
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data) => {
      const c = (data as GetApprovalDetailResponse).info.apply_data.contents[0] as {
        control: string;
      };
      expect(c.control).toBe("FutureControl");
    });
  });

  test("E2: unknown fields on ApprovalDetail pass through", async () => {
    const augmented = {
      errcode: 0,
      errmsg: "ok",
      info: {
        ...canonicalResponse.info,
        future_server_field: "x",
      },
    };
    const { call } = registerAndGet(
      stubApi(async () => augmented as unknown as GetApprovalDetailResponse),
    );
    const res = await call({ sp_no: "x" });
    assertMcpSuccess(res, (data) => {
      const raw = data as unknown as { info: Record<string, unknown> };
      expect(raw.info.future_server_field).toBe("x");
    });
  });
});

describe("approval_get_detail — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50060, "bad");
      }),
    );
    const res = await call({ sp_no: "x" });
    assertMcpError(res, 50060);
  });

  test("U6: catalogued 301025 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(301025, "not found");
      }),
    );
    const res = await call({ sp_no: "ghost" });
    assertMcpError(res, 301025);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U6: catalogued 301055 (cross-app) gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(301055, "cross-app");
      }),
    );
    const res = await call({ sp_no: "x" });
    assertMcpError(res, 301055);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(4444, "odd");
      }),
    );
    const res = await call({ sp_no: "x" });
    assertMcpError(res, 4444);
    expect(res.content[0]?.text).toContain("odd");
  });
});

function indexById<T extends { id: string }>(arr: T[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const x of arr) out[x.id] = x;
  return out;
}
