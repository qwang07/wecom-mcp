import { describe, expect, test } from "bun:test";
import { registerFormTools } from "../../../../src/modules/doc/tools/form-tools";
import { WeComApiError } from "../../../../src/errors";
import type { FormApi } from "../../../../src/modules/doc/api/form";
import type {
  DocGetFormStatisticRequest,
  DocGetFormStatisticResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubFormApi,
  stubFormCache,
  type ToolView,
} from "../../support/doc-test-helpers";

const reqTypeOneResponse: DocGetFormStatisticResponse = {
  errcode: 0,
  errmsg: "ok",
  fill_cnt: 42,
  fill_user_cnt: 30,
  unfill_user_cnt: 12,
};

const reqTypeTwoResponse: DocGetFormStatisticResponse = {
  errcode: 0,
  errmsg: "ok",
  fill_cnt: 3,
  fill_user_cnt: 3,
  unfill_user_cnt: 0,
  submit_users: [
    { userid: "u1", user_name: "Alice", submit_time: 1730476800, answer_id: 1001 },
    // Anonymous submission: no userid / tmp_external_userid / user_name
    { submit_time: 1730476900, answer_id: 1002 },
    {
      tmp_external_userid: "ext_xyz",
      user_name: "Bob (external)",
      submit_time: 1730477000,
      answer_id: 1003,
    },
  ],
  has_more: true,
  cursor: 1003,
};

const reqTypeThreeResponse: DocGetFormStatisticResponse = {
  errcode: 0,
  errmsg: "ok",
  fill_cnt: 5,
  fill_user_cnt: 5,
  unfill_user_cnt: 2,
  unfill_users: [
    { userid: "u9", user_name: "Charlie" },
    { userid: "u10", user_name: "Dave" },
  ],
  has_more: false,
};

function registerAndGet(api: FormApi): ToolView {
  const server = makeServer();
  registerFormTools(server, api, stubFormCache());
  return getRegisteredTool(server, "doc_get_form_statistic");
}
const stubApi = (getFormStatistic: FormApi["getFormStatistic"]) =>
  stubFormApi({ getFormStatistic });

describe("doc_get_form_statistic — U1 success", () => {
  test("req_type=1 returns stats-only", async () => {
    const { call } = registerAndGet(stubApi(async () => reqTypeOneResponse));
    const res = await call({ repeated_id: "cycle_001", req_type: 1 });
    assertMcpSuccess(res, (data: DocGetFormStatisticResponse) => {
      expect(data.fill_cnt).toBe(42);
      expect(data.fill_user_cnt).toBe(30);
      expect(data.unfill_user_cnt).toBe(12);
      expect(data.submit_users).toBeUndefined();
      expect(data.unfill_users).toBeUndefined();
    });
  });

  test("req_type=2 returns submit_users incl. anonymous entries", async () => {
    const { call } = registerAndGet(stubApi(async () => reqTypeTwoResponse));
    const res = await call({
      repeated_id: "cycle_001",
      req_type: 2,
      start_time: 1730390400, // day start
      end_time: 1730476799, // day end
    });
    assertMcpSuccess(res, (data: DocGetFormStatisticResponse) => {
      expect(data.submit_users).toHaveLength(3);
      const anon = data.submit_users?.[1];
      expect(anon?.userid).toBeUndefined();
      expect(anon?.tmp_external_userid).toBeUndefined();
      expect(anon?.user_name).toBeUndefined();
      expect(anon?.answer_id).toBe(1002);
      expect(data.has_more).toBe(true);
      expect(data.cursor).toBe(1003);
    });
  });

  test("req_type=3 returns unfill_users list", async () => {
    const { call } = registerAndGet(stubApi(async () => reqTypeThreeResponse));
    const res = await call({ repeated_id: "cycle_001", req_type: 3 });
    assertMcpSuccess(res, (data: DocGetFormStatisticResponse) => {
      expect(data.unfill_users).toHaveLength(2);
      expect(data.has_more).toBe(false);
    });
  });

  test("forwards all params incl. pagination cursor", async () => {
    const calls: DocGetFormStatisticRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return reqTypeTwoResponse;
      }),
    );
    await call({
      repeated_id: "cycle_xyz",
      req_type: 2,
      start_time: 1730390400,
      end_time: 1730476799,
      limit: 500,
      cursor: 1002,
    });
    expect(calls[0]).toEqual({
      repeated_id: "cycle_xyz",
      req_type: 2,
      start_time: 1730390400,
      end_time: 1730476799,
      limit: 500,
      cursor: 1002,
    });
  });

  test("req_type=1 omits time/pagination from API body", async () => {
    const calls: DocGetFormStatisticRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return reqTypeOneResponse;
      }),
    );
    await call({ repeated_id: "cycle_001", req_type: 1 });
    expect(calls[0]?.start_time).toBeUndefined();
    expect(calls[0]?.end_time).toBeUndefined();
    expect(calls[0]?.limit).toBeUndefined();
    expect(calls[0]?.cursor).toBeUndefined();
  });
});

describe("doc_get_form_statistic — readOnlyHint", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => reqTypeOneResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_get_form_statistic — U2/U3 zod validation", () => {
  test("U2: missing repeated_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => reqTypeOneResponse));
    expect(inputSchema.safeParse({ req_type: 1 }).success).toBe(false);
  });

  test("U2: missing req_type rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => reqTypeOneResponse));
    expect(inputSchema.safeParse({ repeated_id: "c" }).success).toBe(false);
  });

  test("U3: empty repeated_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => reqTypeOneResponse));
    expect(inputSchema.safeParse({ repeated_id: "", req_type: 1 }).success).toBe(false);
  });

  test("U3: req_type outside {1,2,3} rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => reqTypeOneResponse));
    expect(inputSchema.safeParse({ repeated_id: "c", req_type: 0 }).success).toBe(false);
    expect(inputSchema.safeParse({ repeated_id: "c", req_type: 4 }).success).toBe(false);
  });

  test("U3: limit > 10000 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => reqTypeOneResponse));
    expect(
      inputSchema.safeParse({
        repeated_id: "c",
        req_type: 2,
        start_time: 0,
        end_time: 1,
        limit: 10001,
      }).success,
    ).toBe(false);
  });

  test("U3: limit < 1 rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => reqTypeOneResponse));
    expect(
      inputSchema.safeParse({ repeated_id: "c", req_type: 1, limit: 0 }).success,
    ).toBe(false);
  });
});

describe("doc_get_form_statistic — C1/C2 conditional (handler)", () => {
  test("C1: req_type=2 without start_time rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => reqTypeTwoResponse));
    const res = await call({
      repeated_id: "c",
      req_type: 2,
      end_time: 1730476799,
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/start_time|end_time|req_type.*2/i);
  });

  test("C1: req_type=2 without end_time rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => reqTypeTwoResponse));
    const res = await call({
      repeated_id: "c",
      req_type: 2,
      start_time: 1730390400,
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/start_time|end_time|req_type.*2/i);
  });

  test("C2: req_type=2 with start_time >= end_time rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => reqTypeTwoResponse));
    const res = await call({
      repeated_id: "c",
      req_type: 2,
      start_time: 1730476800,
      end_time: 1730476800,
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/start_time|end_time|range/i);
  });
});

describe("doc_get_form_statistic — T1/T2 day alignment (handler)", () => {
  test("T1: start_time not day-aligned (00:00:00 UTC) rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => reqTypeTwoResponse));
    // 1730476801 = day-start + 1s
    const res = await call({
      repeated_id: "c",
      req_type: 2,
      start_time: 1730476801,
      end_time: 1730563199,
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/start_time|day.?align|00:00|midnight/i);
  });

  test("T1: end_time not day-aligned (23:59:59 UTC) rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => reqTypeTwoResponse));
    // 1730563200 = next day 00:00:00, not previous 23:59:59
    const res = await call({
      repeated_id: "c",
      req_type: 2,
      start_time: 1730476800,
      end_time: 1730563200,
    });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/end_time|day.?align|23:59/i);
  });

  test("T2: aligned timestamps accepted", async () => {
    const calls: DocGetFormStatisticRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return reqTypeTwoResponse;
      }),
    );
    const res = await call({
      repeated_id: "c",
      req_type: 2,
      start_time: 1730476800, // Asia/Shanghai 2024-11-02 00:00:00
      end_time: 1730563199, // Asia/Shanghai 2024-11-02 23:59:59
    });
    assertMcpSuccess(res);
    expect(calls[0]?.start_time).toBe(1730476800);
    expect(calls[0]?.end_time).toBe(1730563199);
  });
});

describe("doc_get_form_statistic — G1/G2/G3 pagination", () => {
  test("G1: first page — no cursor — returns cursor+has_more", async () => {
    const calls: DocGetFormStatisticRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return reqTypeTwoResponse;
      }),
    );
    const res = await call({
      repeated_id: "c",
      req_type: 2,
      start_time: 1730476800,
      end_time: 1730563199,
    });
    expect(calls[0]?.cursor).toBeUndefined();
    assertMcpSuccess(res, (data: DocGetFormStatisticResponse) => {
      expect(data.has_more).toBe(true);
      expect(data.cursor).toBe(1003);
    });
  });

  test("G2: follow-up call with cursor forwarded", async () => {
    const calls: DocGetFormStatisticRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return reqTypeTwoResponse;
      }),
    );
    await call({
      repeated_id: "c",
      req_type: 2,
      start_time: 1730476800,
      end_time: 1730563199,
      cursor: 1003,
    });
    expect(calls[0]?.cursor).toBe(1003);
  });

  test("G3: exhausted — has_more:false returned through", async () => {
    const { call } = registerAndGet(stubApi(async () => reqTypeThreeResponse));
    const res = await call({ repeated_id: "c", req_type: 3 });
    assertMcpSuccess(res, (data: DocGetFormStatisticResponse) => {
      expect(data.has_more).toBe(false);
    });
  });
});

describe("doc_get_form_statistic — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50471, "form not found");
      }),
    );
    const res = await call({ repeated_id: "c", req_type: 1 });
    assertMcpError(res, 50471);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7740, "odd");
      }),
    );
    const res = await call({ repeated_id: "c", req_type: 1 });
    assertMcpError(res, 7740);
    expect(res.content[0]?.text).toContain("odd");
  });
});
