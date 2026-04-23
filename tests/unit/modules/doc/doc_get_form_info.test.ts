import { describe, expect, test } from "bun:test";
import { registerFormTools } from "../../../../src/modules/doc/tools/form-tools";
import { WeComApiError } from "../../../../src/errors";
import type { FormApi } from "../../../../src/modules/doc/api/form";
import type {
  DocGetFormInfoRequest,
  DocGetFormInfoResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubFormApi,
  stubFormCache,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/get_form_info.success.json";

const canonicalResponse = fixture as DocGetFormInfoResponse;

function registerAndGet(api: FormApi): ToolView {
  const server = makeServer();
  registerFormTools(server, api, stubFormCache());
  return getRegisteredTool(server, "doc_get_form_info");
}
const stubApi = (getFormInfo: FormApi["getFormInfo"]) => stubFormApi({ getFormInfo });

describe("doc_get_form_info — U1 success", () => {
  test("returns full form_info incl. repeated_id + rule_ctime/rule_mtime", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ formid: "f1" });
    assertMcpSuccess(res, (data: DocGetFormInfoResponse) => {
      const info = data.form_info as {
        formid: string;
        form_title: string;
        repeated_id: string[];
        form_setting: { timed_repeat_info: { rule_ctime: number; rule_mtime: number } };
      };
      expect(info.formid).toBe("form_001");
      expect(info.repeated_id).toEqual(["cycle_001", "cycle_002"]);
      expect(info.form_setting.timed_repeat_info.rule_ctime).toBe(1730476800);
      expect(info.form_setting.timed_repeat_info.rule_mtime).toBe(1730563200);
    });
  });

  test("forwards formid", async () => {
    const calls: DocGetFormInfoRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ formid: "xyz" });
    expect(calls[0]?.formid).toBe("xyz");
  });
});

describe("doc_get_form_info — readOnlyHint", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_get_form_info — U2/U3 zod validation", () => {
  test("U2: missing formid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: empty formid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ formid: "" }).success).toBe(false);
  });
});

describe("doc_get_form_info — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50470, "form not found");
      }),
    );
    const res = await call({ formid: "f1" });
    assertMcpError(res, 50470);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7739, "odd");
      }),
    );
    const res = await call({ formid: "f1" });
    assertMcpError(res, 7739);
    expect(res.content[0]?.text).toContain("odd");
  });
});
