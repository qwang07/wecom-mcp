import { describe, expect, test } from "bun:test";
import { registerFormTools } from "../../../../src/modules/doc/tools/form-tools";
import { WeComApiError } from "../../../../src/errors";
import type { FormApi } from "../../../../src/modules/doc/api/form";
import type {
  DocCreateFormRequest,
  DocCreateFormResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubFormApi,
  stubFormCache,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: DocCreateFormResponse = {
  errcode: 0,
  errmsg: "ok",
  formid: "form_001",
};

function registerAndGet(api: FormApi): ToolView {
  const server = makeServer();
  registerFormTools(server, api, stubFormCache());
  return getRegisteredTool(server, "doc_create_form");
}
const stubApi = (createForm: FormApi["createForm"]) => stubFormApi({ createForm });

const minimalForm: DocCreateFormRequest["form_info"] = {
  form_title: "Test Form",
  form_question: {
    items: [
      { question_id: 1, title: "Q1", pos: 1, status: 1, reply_type: 1, must_reply: false },
    ],
  },
};

describe("doc_create_form — U1 success", () => {
  test("returns formid", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ form_info: minimalForm });
    assertMcpSuccess(res, (data: DocCreateFormResponse) => {
      expect(data.formid).toBe("form_001");
    });
  });

  test("forwards spaceid + fatherid + form_info", async () => {
    const calls: DocCreateFormRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ spaceid: "SP", fatherid: "F", form_info: minimalForm });
    expect(calls[0]?.spaceid).toBe("SP");
    expect(calls[0]?.fatherid).toBe("F");
    expect(calls[0]?.form_info).toEqual(minimalForm);
  });

  test("default location: spaceid+fatherid both omitted", async () => {
    const calls: DocCreateFormRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({ form_info: minimalForm });
    expect(calls[0]?.spaceid).toBeUndefined();
    expect(calls[0]?.fatherid).toBeUndefined();
  });
});

describe("doc_create_form — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_create_form — U2/U3 zod validation", () => {
  test("U2: missing form_info rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: form_info non-object rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ form_info: "not-object" }).success).toBe(false);
  });
});

describe("doc_create_form — spaceid/fatherid pairing constraint (handler)", () => {
  test("only spaceid rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ spaceid: "SP", form_info: minimalForm });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/spaceid|fatherid|paired/i);
  });

  test("only fatherid rejected", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ fatherid: "F", form_info: minimalForm });
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toMatch(/spaceid|fatherid|paired/i);
  });
});

describe("doc_create_form — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50450, "form validation");
      }),
    );
    const res = await call({ form_info: minimalForm });
    assertMcpError(res, 50450);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7737, "odd");
      }),
    );
    const res = await call({ form_info: minimalForm });
    assertMcpError(res, 7737);
    expect(res.content[0]?.text).toContain("odd");
  });
});
