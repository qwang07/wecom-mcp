import { describe, expect, test } from "bun:test";
import { registerTemplateTools } from "../../../../src/modules/approval/tools/template-tools";
import { WeComApiError } from "../../../../src/errors";
import type { TemplateApi } from "../../../../src/modules/approval/api/template";
import type {
  UpdateTemplateRequest,
  UpdateTemplateResponse,
} from "../../../../src/modules/approval/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubTemplateApi,
  stubTemplateCache,
  type ToolView,
} from "../../support/approval-test-helpers";

const canonicalResponse: UpdateTemplateResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: TemplateApi): ToolView {
  const server = makeServer();
  registerTemplateTools(server, api, stubTemplateCache());
  return getRegisteredTool(server, "approval_update_template");
}
const stubApi = (updateTemplate: TemplateApi["updateTemplate"]) =>
  stubTemplateApi({ updateTemplate });

const goodRequest = (overrides: Partial<UpdateTemplateRequest> = {}): UpdateTemplateRequest => ({
  template_id: "tpl_abc123",
  template_name: [{ text: "请假申请", lang: "zh_CN" }],
  template_content: {
    controls: [
      {
        property: { control: "Text", id: "Text-01", title: [{ text: "姓名", lang: "zh_CN" }] },
        config: {},
      },
    ],
  },
  ...overrides,
} as UpdateTemplateRequest);

describe("approval_update_template — T-D.9 cache write-through", () => {
  test("on success, recordUpdate called with template_id + zh_CN name", async () => {
    const server = makeServer();
    const cache = stubTemplateCache();
    const api = stubApi(async () => canonicalResponse);
    registerTemplateTools(server, api, cache);
    const tool = getRegisteredTool(server, "approval_update_template");
    await tool.call(
      goodRequest({
        template_id: "tpl_xyz",
        template_name: [{ text: "请假申请 v2", lang: "zh_CN" }],
      } as UpdateTemplateRequest),
    );
    expect(cache.callLog).toHaveLength(1);
    expect(cache.callLog[0]).toEqual({
      method: "recordUpdate",
      template_id: "tpl_xyz",
      name: "请假申请 v2",
    });
  });

  test("on API error, cache is NOT written", async () => {
    const server = makeServer();
    const cache = stubTemplateCache();
    const api = stubApi(async () => {
      throw new WeComApiError(301115, "custom print format configured");
    });
    registerTemplateTools(server, api, cache);
    const tool = getRegisteredTool(server, "approval_update_template");
    await tool.call(goodRequest());
    expect(cache.callLog).toEqual([]);
  });
});

describe("approval_update_template — U1 success", () => {
  test("valid request returns success", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodRequest());
    assertMcpSuccess(res, (data: UpdateTemplateResponse) => {
      expect(data.errcode).toBe(0);
    });
  });

  test("forwards template_id + body to api.updateTemplate", async () => {
    const calls: UpdateTemplateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    const req = goodRequest({ template_id: "tpl_xyz" });
    await call(req);
    expect(calls[0]?.template_id).toBe("tpl_xyz");
    expect(calls[0]?.template_name).toEqual(req.template_name);
    expect(calls[0]?.template_content).toEqual(req.template_content);
  });
});

describe("approval_update_template — no annotation (write tool)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("approval_update_template — U2/U3 zod input validation", () => {
  test("U2: missing template_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const { template_id: _, ...rest } = goodRequest();
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U3: empty template_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodRequest({ template_id: "" })).success).toBe(false);
  });

  test("U3: template_id non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ ...goodRequest(), template_id: 123 }).success,
    ).toBe(false);
  });
});

describe("approval_update_template — reused constraints from T-D.2", () => {
  test("template_name > 40 chars rejected (shared TemplateNameFieldSchema)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({ template_name: [{ text: "x".repeat(41), lang: "zh_CN" }] }),
      ).success,
    ).toBe(false);
  });

  test("Vacation/Attendance mutex (shared TemplateContentFieldSchema)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const vacation = {
      property: { control: "Vacation", id: "Vacation-01", title: [{ text: "请假", lang: "zh_CN" }] },
      config: {},
    };
    const attendance = {
      property: { control: "Attendance", id: "Attendance-01", title: [{ text: "出差", lang: "zh_CN" }] },
      config: {
        attendance: {
          type: 3,
          date_range: { type: "halfday", official_holiday: 0, perday_duration: 28800 },
        },
      },
    };
    expect(
      inputSchema.safeParse(
        goodRequest({
          template_content: { controls: [vacation, attendance] as never },
        }),
      ).success,
    ).toBe(false);
  });

  test("empty controls array rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(goodRequest({ template_content: { controls: [] } })).success,
    ).toBe(false);
  });

  test("Table containing Vacation rejected (recursive)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const vac = {
      property: { control: "Vacation", id: "Vacation-01", title: [{ text: "请假", lang: "zh_CN" }] },
      config: {},
    };
    const tbl = {
      property: { control: "Table", id: "Table-01", title: [{ text: "t", lang: "zh_CN" }] },
      config: { table: { print_format: 0, children: [vac] } },
    };
    expect(
      inputSchema.safeParse(goodRequest({ template_content: { controls: [tbl] as never } }))
        .success,
    ).toBe(false);
  });
});

describe("approval_update_template — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50030, "bad");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 50030);
  });

  test("U6: catalogued 301115 (custom print format blocked) gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(301115, "custom print format");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 301115);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U6: catalogued 301055 (cross-app access) gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(301055, "cross-app");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 301055);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7777, "quirky");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 7777);
    expect(res.content[0]?.text).toContain("quirky");
  });
});
