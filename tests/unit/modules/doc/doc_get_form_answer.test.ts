import { describe, expect, test } from "bun:test";
import { registerFormTools } from "../../../../src/modules/doc/tools/form-tools";
import { WeComApiError } from "../../../../src/errors";
import type { FormApi } from "../../../../src/modules/doc/api/form";
import type {
  DocGetFormAnswerRequest,
  DocGetFormAnswerResponse,
  FormAnswer,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubFormApi,
  stubFormCache,
  type ToolView,
} from "../../support/doc-test-helpers";

function mkAnswer(overrides: Partial<FormAnswer> = {}): FormAnswer {
  return {
    answer_id: 1001,
    userid: "u1",
    user_name: "Alice",
    ctime: 1730476800,
    mtime: 1730476900,
    reply: { items: [{ question_id: 1, text_reply: "hello" }] },
    answer_status: 1,
    ...overrides,
  };
}

function mkResponse(answers: FormAnswer[]): DocGetFormAnswerResponse {
  return {
    errcode: 0,
    errmsg: "ok",
    answer: { answer_list: answers },
  };
}

function registerAndGet(api: FormApi): ToolView {
  const server = makeServer();
  registerFormTools(server, api, stubFormCache());
  return getRegisteredTool(server, "doc_get_form_answer");
}
const stubApi = (getFormAnswer: FormApi["getFormAnswer"]) =>
  stubFormApi({ getFormAnswer });

describe("doc_get_form_answer — U1 success", () => {
  test("single answer returned", async () => {
    const { call } = registerAndGet(stubApi(async () => mkResponse([mkAnswer()])));
    const res = await call({ repeated_id: "cycle_001", answer_ids: [1001] });
    assertMcpSuccess(res, (data: DocGetFormAnswerResponse) => {
      expect(data.answer.answer_list).toHaveLength(1);
      expect(data.answer.answer_list[0]?.answer_id).toBe(1001);
    });
  });

  test("anonymous answer omits identity fields", async () => {
    const anon = mkAnswer({
      answer_id: 2002,
      userid: undefined,
      user_name: undefined,
    });
    const { call } = registerAndGet(stubApi(async () => mkResponse([anon])));
    const res = await call({ repeated_id: "c", answer_ids: [2002] });
    assertMcpSuccess(res, (data: DocGetFormAnswerResponse) => {
      const a = data.answer.answer_list[0]!;
      expect(a.userid).toBeUndefined();
      expect(a.tmp_external_userid).toBeUndefined();
      expect(a.user_name).toBeUndefined();
      expect(a.answer_id).toBe(2002);
    });
  });

  test("answer_status=3 (removed) surfaces through", async () => {
    const removed = mkAnswer({
      answer_status: 3,
      reply: { items: [] },
    });
    const { call } = registerAndGet(stubApi(async () => mkResponse([removed])));
    const res = await call({ repeated_id: "c", answer_ids: [1001] });
    assertMcpSuccess(res, (data: DocGetFormAnswerResponse) => {
      expect(data.answer.answer_list[0]?.answer_status).toBe(3);
    });
  });

  test("forwards repeated_id + answer_ids", async () => {
    const calls: DocGetFormAnswerRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return mkResponse([mkAnswer()]);
      }),
    );
    await call({ repeated_id: "cycle_xyz", answer_ids: [1, 2, 3] });
    expect(calls[0]?.repeated_id).toBe("cycle_xyz");
    expect(calls[0]?.answer_ids).toEqual([1, 2, 3]);
  });
});

describe("doc_get_form_answer — readOnlyHint", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => mkResponse([])));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_get_form_answer — U2/U3 zod validation", () => {
  test("U2: missing repeated_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => mkResponse([])));
    expect(inputSchema.safeParse({ answer_ids: [1] }).success).toBe(false);
  });

  test("U2: missing answer_ids rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => mkResponse([])));
    expect(inputSchema.safeParse({ repeated_id: "c" }).success).toBe(false);
  });

  test("U3: empty repeated_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => mkResponse([])));
    expect(
      inputSchema.safeParse({ repeated_id: "", answer_ids: [1] }).success,
    ).toBe(false);
  });

  test("U3: non-integer answer_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => mkResponse([])));
    expect(
      inputSchema.safeParse({ repeated_id: "c", answer_ids: [1.5] }).success,
    ).toBe(false);
  });
});

describe("doc_get_form_answer — B1/B2/B3 batch", () => {
  test("B1: 100 answer_ids (at batch limit) → single API call", async () => {
    const calls: DocGetFormAnswerRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return mkResponse(p.answer_ids.map((id) => mkAnswer({ answer_id: id })));
      }),
    );
    const ids = Array.from({ length: 100 }, (_, i) => i + 1);
    const res = await call({ repeated_id: "c", answer_ids: ids });
    assertMcpSuccess(res, (data: DocGetFormAnswerResponse) => {
      expect(data.answer.answer_list).toHaveLength(100);
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.answer_ids).toHaveLength(100);
  });

  test("B2: 150 answer_ids → 2 API calls (chunks of 100 + 50), results concatenated", async () => {
    const calls: DocGetFormAnswerRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return mkResponse(p.answer_ids.map((id) => mkAnswer({ answer_id: id })));
      }),
    );
    const ids = Array.from({ length: 150 }, (_, i) => i + 1);
    const res = await call({ repeated_id: "c", answer_ids: ids });
    expect(calls).toHaveLength(2);
    expect(calls[0]?.answer_ids).toHaveLength(100);
    expect(calls[1]?.answer_ids).toHaveLength(50);
    assertMcpSuccess(res, (data: DocGetFormAnswerResponse) => {
      expect(data.answer.answer_list).toHaveLength(150);
      // order preserved (first chunk 1..100, then 101..150)
      expect(data.answer.answer_list[0]?.answer_id).toBe(1);
      expect(data.answer.answer_list[99]?.answer_id).toBe(100);
      expect(data.answer.answer_list[100]?.answer_id).toBe(101);
      expect(data.answer.answer_list[149]?.answer_id).toBe(150);
    });
  });

  test("B2: 250 answer_ids → 3 API calls (100+100+50)", async () => {
    const calls: DocGetFormAnswerRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return mkResponse(p.answer_ids.map((id) => mkAnswer({ answer_id: id })));
      }),
    );
    const ids = Array.from({ length: 250 }, (_, i) => i + 1);
    await call({ repeated_id: "c", answer_ids: ids });
    expect(calls.map((c) => c.answer_ids.length)).toEqual([100, 100, 50]);
  });

  test("B2: chunk error aborts — subsequent chunks NOT called", async () => {
    const calls: DocGetFormAnswerRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        if (calls.length === 2) throw new WeComApiError(50480, "midway fail");
        return mkResponse(p.answer_ids.map((id) => mkAnswer({ answer_id: id })));
      }),
    );
    const ids = Array.from({ length: 250 }, (_, i) => i + 1);
    const res = await call({ repeated_id: "c", answer_ids: ids });
    assertMcpError(res, 50480);
    expect(calls).toHaveLength(2); // third chunk not attempted
  });

  test("B3: empty answer_ids rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => mkResponse([])));
    expect(
      inputSchema.safeParse({ repeated_id: "c", answer_ids: [] }).success,
    ).toBe(false);
  });
});

describe("doc_get_form_answer — F1 preflight chain in description", () => {
  test("description mentions doc_get_form_info + doc_get_form_statistic", () => {
    const { description } = registerAndGet(stubApi(async () => mkResponse([])));
    expect(description).toContain("doc_get_form_info");
    expect(description).toContain("doc_get_form_statistic");
  });
});

describe("doc_get_form_answer — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50472, "form not found");
      }),
    );
    const res = await call({ repeated_id: "c", answer_ids: [1] });
    assertMcpError(res, 50472);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7741, "odd");
      }),
    );
    const res = await call({ repeated_id: "c", answer_ids: [1] });
    assertMcpError(res, 7741);
    expect(res.content[0]?.text).toContain("odd");
  });
});
