import { describe, expect, test } from "bun:test";
import { registerTemplateTools } from "../../../../src/modules/approval/tools/template-tools";
import { WeComApiError } from "../../../../src/errors";
import type { TemplateApi } from "../../../../src/modules/approval/api/template";
import type {
  GetTemplateRequest,
  GetTemplateResponse,
} from "../../../../src/modules/approval/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubTemplateApi,
  stubTemplateCache,
  type ToolView,
} from "../../support/approval-test-helpers";
import fixture from "../../../fixtures/approval/get_template.success.json";

const canonicalResponse = fixture as unknown as GetTemplateResponse;

function registerAndGet(api: TemplateApi): ToolView {
  const server = makeServer();
  registerTemplateTools(server, api, stubTemplateCache());
  return getRegisteredTool(server, "approval_get_template");
}
const stubApi = (getTemplateDetail: TemplateApi["getTemplateDetail"]) =>
  stubTemplateApi({ getTemplateDetail });

describe("approval_get_template — T-D.9 cache write-through", () => {
  test("on success, recordFetch called with zh_CN name + full definition", async () => {
    const server = makeServer();
    const cache = stubTemplateCache();
    const api = stubApi(async () => canonicalResponse);
    registerTemplateTools(server, api, cache);
    const tool = getRegisteredTool(server, "approval_get_template");
    await tool.call({ template_id: "tpl_abc" });
    expect(cache.callLog).toHaveLength(1);
    expect(cache.callLog[0]).toMatchObject({
      method: "recordFetch",
      template_id: "tpl_abc",
      name_from_api: "请假申请",
    });
    // definition is the raw response object
    const entry = cache.callLog[0] as { definition: unknown };
    expect(entry.definition).toBe(canonicalResponse as unknown as object);
  });

  test("on API error, cache is NOT written", async () => {
    const server = makeServer();
    const cache = stubTemplateCache();
    const api = stubApi(async () => {
      throw new WeComApiError(301055, "cross-app access");
    });
    registerTemplateTools(server, api, cache);
    const tool = getRegisteredTool(server, "approval_get_template");
    await tool.call({ template_id: "tpl_abc" });
    expect(cache.callLog).toEqual([]);
  });
});

describe("approval_get_template — U1 success", () => {
  test("valid request returns template_detail with read-side extras", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ template_id: "tpl_abc" });
    assertMcpSuccess(res, (data: GetTemplateResponse) => {
      expect(data.template_detail.template_names).toHaveLength(2);
      expect(data.template_detail.template_names[0]?.text).toBe("请假申请");
      expect(data.template_detail.template_content.controls).toHaveLength(3);
    });
  });

  test("forwards template_id to api.getTemplateDetail", async () => {
    const calls: GetTemplateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ template_id: "tpl_xyz" });
    expect(calls[0]?.template_id).toBe("tpl_xyz");
  });

  test("Selector options have LangText[] values (read-side shape, not single LangText)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ template_id: "tpl_abc" });
    assertMcpSuccess(res, (data: GetTemplateResponse) => {
      const selector = data.template_detail.template_content.controls[1];
      const sel = (selector?.config as { selector: { options: Array<{ value: Array<{ text: string }> }> } }).selector;
      expect(Array.isArray(sel.options[0]?.value)).toBe(true);
      expect(sel.options[0]?.value[0]?.text).toBe("年假");
    });
  });

  test("Vacation control carries vacation_list (read-side extra)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ template_id: "tpl_abc" });
    assertMcpSuccess(res, (data: GetTemplateResponse) => {
      const vac = data.template_detail.template_content.controls[2];
      const vl = (vac?.config as { vacation_list: { item: Array<{ id: number }> } }).vacation_list;
      expect(vl.item).toHaveLength(2);
      expect(vl.item[0]?.id).toBe(1);
    });
  });
});

describe("approval_get_template — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("approval_get_template — U2/U3 zod input validation", () => {
  test("U2: missing template_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: empty template_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ template_id: "" }).success).toBe(false);
  });

  test("U3: template_id non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ template_id: 123 }).success).toBe(false);
  });
});

describe("approval_get_template — E1/E2 forward compat (response passthrough)", () => {
  test("E1: unknown control type passes through (handler does not re-validate schema)", async () => {
    // WeCom might ship a new control type like "MultiLevelSelector" in future;
    // the handler must return it as-is without choking.
    const futureResponse = {
      errcode: 0,
      errmsg: "ok",
      template_detail: {
        template_names: [{ text: "x", lang: "zh_CN" }],
        template_content: {
          controls: [
            {
              property: {
                control: "MultiLevelSelector",
                id: "MLS-01",
                title: [{ text: "级联", lang: "zh_CN" }],
              },
              config: { multi_level: { levels: 3 } },
            },
          ],
        },
      },
    } as unknown as GetTemplateResponse;
    const { call } = registerAndGet(stubApi(async () => futureResponse));
    const res = await call({ template_id: "tpl" });
    assertMcpSuccess(res, (data) => {
      const c = (data as GetTemplateResponse).template_detail.template_content.controls[0];
      // @ts-expect-error intentionally unknown variant at runtime
      expect(c?.property.control).toBe("MultiLevelSelector");
    });
  });

  test("E2: unknown fields on known control type pass through", async () => {
    // Simulate WeCom adding a `new_server_side_hint` field to a Text control.
    const augmented = {
      errcode: 0,
      errmsg: "ok",
      template_detail: {
        template_names: [{ text: "x", lang: "zh_CN" }],
        template_content: {
          controls: [
            {
              property: {
                control: "Text",
                id: "Text-01",
                title: [{ text: "t", lang: "zh_CN" }],
                new_server_side_hint: "xyz",
              },
              config: {},
              unknown_sibling_field: { foo: "bar" },
            },
          ],
        },
        extra_top_level_field: 42,
      },
    } as unknown as GetTemplateResponse;
    const { call } = registerAndGet(stubApi(async () => augmented));
    const res = await call({ template_id: "tpl" });
    assertMcpSuccess(res, (data) => {
      const raw = data as unknown as {
        template_detail: {
          template_content: { controls: Array<Record<string, unknown>> };
          extra_top_level_field?: number;
        };
      };
      expect(raw.template_detail.extra_top_level_field).toBe(42);
      const c = raw.template_detail.template_content.controls[0] as Record<string, unknown>;
      expect(c?.unknown_sibling_field).toEqual({ foo: "bar" });
      const prop = c?.property as Record<string, unknown>;
      expect(prop.new_server_side_hint).toBe("xyz");
    });
  });
});

describe("approval_get_template — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50040, "bad");
      }),
    );
    const res = await call({ template_id: "tpl" });
    assertMcpError(res, 50040);
  });

  test("U6: catalogued 301025 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(301025, "template not found");
      }),
    );
    const res = await call({ template_id: "tpl-ghost" });
    assertMcpError(res, 301025);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U6: catalogued 301026 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(301026, "not visible");
      }),
    );
    const res = await call({ template_id: "tpl" });
    assertMcpError(res, 301026);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(6666, "odd");
      }),
    );
    const res = await call({ template_id: "tpl" });
    assertMcpError(res, 6666);
    expect(res.content[0]?.text).toContain("odd");
  });
});
