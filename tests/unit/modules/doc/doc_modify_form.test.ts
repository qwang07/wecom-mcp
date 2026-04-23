import { describe, expect, test } from "bun:test";
import { registerFormTools } from "../../../../src/modules/doc/tools/form-tools";
import { WeComApiError } from "../../../../src/errors";
import type { FormApi } from "../../../../src/modules/doc/api/form";
import type {
  DocModifyFormRequest,
  DocModifyFormResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubFormApi,
  stubFormCache,
  type ToolView,
} from "../../support/doc-test-helpers";

const okResponse: DocModifyFormResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: FormApi): ToolView {
  const server = makeServer();
  registerFormTools(server, api, stubFormCache());
  return getRegisteredTool(server, "doc_modify_form");
}
const stubApi = (modifyForm: FormApi["modifyForm"]) => stubFormApi({ modifyForm });

describe("doc_modify_form — U1 success", () => {
  test("oper=1 with form_question accepted", async () => {
    const calls: DocModifyFormRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return okResponse;
      }),
    );
    await call({
      oper: 1,
      formid: "f1",
      form_info: {
        form_title: "Updated",
        form_question: { items: [] },
      },
    });
    expect(calls[0]?.oper).toBe(1);
    expect(calls[0]?.formid).toBe("f1");
  });

  test("oper=2 with form_setting accepted", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({
      oper: 2,
      formid: "f1",
      form_info: {
        form_setting: { fill_out_auth: 1 },
      },
    });
    assertMcpSuccess(res);
  });

  test("oper without form_info accepted (settings unchanged)", async () => {
    const { call } = registerAndGet(stubApi(async () => okResponse));
    const res = await call({ oper: 1, formid: "f1" });
    assertMcpSuccess(res);
  });
});

describe("doc_modify_form — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => okResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_modify_form — U2/U3 zod validation", () => {
  test("U2: missing oper / formid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ formid: "f1" }).success).toBe(false);
    expect(inputSchema.safeParse({ oper: 1 }).success).toBe(false);
  });

  test("U3: oper outside {1, 2} rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ oper: 0, formid: "f1" }).success).toBe(false);
    expect(inputSchema.safeParse({ oper: 3, formid: "f1" }).success).toBe(false);
  });

  test("U3: empty formid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(inputSchema.safeParse({ oper: 1, formid: "" }).success).toBe(false);
  });

  test("U3: form_info non-object rejected (when provided)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => okResponse));
    expect(
      inputSchema.safeParse({ oper: 1, formid: "f1", form_info: "x" }).success,
    ).toBe(false);
  });
});

describe("doc_modify_form — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50460, "validation");
      }),
    );
    const res = await call({ oper: 1, formid: "f1" });
    assertMcpError(res, 50460);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7738, "odd");
      }),
    );
    const res = await call({ oper: 2, formid: "f1" });
    assertMcpError(res, 7738);
    expect(res.content[0]?.text).toContain("odd");
  });
});
