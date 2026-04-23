import { describe, expect, test } from "bun:test";
import { registerTemplateTools } from "../../../../src/modules/approval/tools/template-tools";
import { WeComApiError } from "../../../../src/errors";
import type { TemplateApi } from "../../../../src/modules/approval/api/template";
import type {
  CreateTemplateRequest,
  CreateTemplateResponse,
} from "../../../../src/modules/approval/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubTemplateApi,
  stubTemplateCache,
  throwingTemplateCache,
  type ToolView,
} from "../../support/approval-test-helpers";
import fixture from "../../../fixtures/approval/create_template.success.json";

const canonicalResponse = fixture as CreateTemplateResponse;

function registerAndGet(api: TemplateApi): ToolView {
  const server = makeServer();
  registerTemplateTools(server, api, stubTemplateCache());
  return getRegisteredTool(server, "approval_create_template");
}
const stubApi = (createTemplate: TemplateApi["createTemplate"]) =>
  stubTemplateApi({ createTemplate });

const goodControl = (id = "Text-01", title = "姓名") => ({
  property: { control: "Text", id, title: [{ text: title, lang: "zh_CN" }] },
  config: {},
});
const goodRequest = (overrides: Partial<CreateTemplateRequest> = {}): CreateTemplateRequest => ({
  template_name: [{ text: "请假申请", lang: "zh_CN" }],
  template_content: { controls: [goodControl()] },
  ...overrides,
} as CreateTemplateRequest);

describe("approval_create_template — T-D.9 cache write-through", () => {
  test("on success, recordCreate called with returned template_id + zh_CN name", async () => {
    const server = makeServer();
    const cache = stubTemplateCache();
    const api = stubApi(async () => canonicalResponse);
    registerTemplateTools(server, api, cache);
    const tool = getRegisteredTool(server, "approval_create_template");
    await tool.call(goodRequest({ template_name: [{ text: "请假申请", lang: "zh_CN" }] }));
    expect(cache.callLog).toHaveLength(1);
    expect(cache.callLog[0]).toEqual({
      method: "recordCreate",
      template_id: canonicalResponse.template_id,
      name: "请假申请",
    });
  });

  test("on API error, cache is NOT written", async () => {
    const server = makeServer();
    const cache = stubTemplateCache();
    const api = stubApi(async () => {
      throw new WeComApiError(301110, "template validation failed");
    });
    registerTemplateTools(server, api, cache);
    const tool = getRegisteredTool(server, "approval_create_template");
    await tool.call(goodRequest());
    expect(cache.callLog).toEqual([]);
  });

  test("I2: cache write failure does NOT propagate to tool handler", async () => {
    // Suppress expected stderr warning during this test.
    const origErr = console.error;
    console.error = () => {};
    try {
      const server = makeServer();
      const api = stubApi(async () => canonicalResponse);
      registerTemplateTools(server, api, throwingTemplateCache("ENOSPC"));
      const tool = getRegisteredTool(server, "approval_create_template");
      const res = await tool.call(goodRequest());
      // Must succeed — LLM must see the template_id to avoid retry dup.
      assertMcpSuccess(res, (data: CreateTemplateResponse) => {
        expect(data.template_id).toBe(canonicalResponse.template_id);
      });
    } finally {
      console.error = origErr;
    }
  });

  test("picks first LangText when no zh_CN entry present", async () => {
    const server = makeServer();
    const cache = stubTemplateCache();
    const api = stubApi(async () => canonicalResponse);
    registerTemplateTools(server, api, cache);
    const tool = getRegisteredTool(server, "approval_create_template");
    await tool.call(
      goodRequest({ template_name: [{ text: "Leave Request", lang: "en" }] }),
    );
    expect(cache.callLog[0]).toMatchObject({ name: "Leave Request" });
  });
});

describe("approval_create_template — U1 success", () => {
  test("valid request returns template_id", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodRequest());
    assertMcpSuccess(res, (data: CreateTemplateResponse) => {
      expect(data.template_id).toBe(canonicalResponse.template_id);
    });
  });

  test("forwards full request body to api.createTemplate", async () => {
    const calls: CreateTemplateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    const req = goodRequest();
    await call(req);
    expect(calls[0]?.template_name).toEqual(req.template_name);
    expect(calls[0]?.template_content).toEqual(req.template_content);
  });
});

describe("approval_create_template — no annotation (write tool)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("approval_create_template — U2/U3 zod input validation", () => {
  test("U2: missing template_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ template_content: { controls: [goodControl()] } }).success,
    ).toBe(false);
  });

  test("U2: missing template_content rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ template_name: [{ text: "x", lang: "zh_CN" }] }).success,
    ).toBe(false);
  });

  test("U3: template_name empty array rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        template_name: [],
        template_content: { controls: [goodControl()] },
      }).success,
    ).toBe(false);
  });

  test("U3: empty controls array rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        template_name: [{ text: "x", lang: "zh_CN" }],
        template_content: { controls: [] },
      }).success,
    ).toBe(false);
  });
});

describe("approval_create_template — constraint: name ≤ 40 chars", () => {
  test("template_name text > 40 chars rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        template_name: [{ text: "x".repeat(41), lang: "zh_CN" }],
        template_content: { controls: [goodControl()] },
      }).success,
    ).toBe(false);
  });

  test("template_name text = 40 chars accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        template_name: [{ text: "x".repeat(40), lang: "zh_CN" }],
        template_content: { controls: [goodControl()] },
      }).success,
    ).toBe(true);
  });

  test("control title > 40 chars rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        template_name: [{ text: "x", lang: "zh_CN" }],
        template_content: { controls: [goodControl("Text-01", "x".repeat(41))] },
      }).success,
    ).toBe(false);
  });

  test("control placeholder > 80 chars rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const ctl = {
      property: {
        control: "Text",
        id: "Text-01",
        title: [{ text: "t", lang: "zh_CN" }],
        placeholder: [{ text: "x".repeat(81), lang: "zh_CN" }],
      },
      config: {},
    };
    expect(
      inputSchema.safeParse({
        template_name: [{ text: "x", lang: "zh_CN" }],
        template_content: { controls: [ctl] },
      }).success,
    ).toBe(false);
  });
});

describe("approval_create_template — constraint: control id format", () => {
  test("malformed id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        template_name: [{ text: "x", lang: "zh_CN" }],
        template_content: { controls: [goodControl("badformat", "t")] },
      }).success,
    ).toBe(false);
  });

  test("Text-01 accepted; Text-foo accepted (format: <ControlType>-<suffix>)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    for (const id of ["Text-01", "Text-foo", "Selector-A1"]) {
      expect(
        inputSchema.safeParse({
          template_name: [{ text: "x", lang: "zh_CN" }],
          template_content: { controls: [goodControl(id, `t-${id}`)] },
        }).success,
      ).toBe(true);
    }
  });
});

describe("approval_create_template — constraint: uniqueness", () => {
  test("duplicate control id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        template_name: [{ text: "x", lang: "zh_CN" }],
        template_content: {
          controls: [goodControl("Text-01", "a"), goodControl("Text-01", "b")],
        },
      }).success,
    ).toBe(false);
  });

  test("duplicate title (same lang) rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        template_name: [{ text: "x", lang: "zh_CN" }],
        template_content: {
          controls: [goodControl("Text-01", "姓名"), goodControl("Text-02", "姓名")],
        },
      }).success,
    ).toBe(false);
  });
});

describe("approval_create_template — constraint: Vacation/Attendance mutex", () => {
  test("both Vacation AND Attendance rejected", () => {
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
      inputSchema.safeParse({
        template_name: [{ text: "x", lang: "zh_CN" }],
        template_content: { controls: [vacation, attendance] },
      }).success,
    ).toBe(false);
  });

  test("Vacation-only accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({
        template_name: [{ text: "x", lang: "zh_CN" }],
        template_content: {
          controls: [
            {
              property: { control: "Vacation", id: "Vacation-01", title: [{ text: "请假", lang: "zh_CN" }] },
              config: {},
            },
          ],
        },
      }).success,
    ).toBe(true);
  });
});

describe("approval_create_template — constraint: Table.children restrictions", () => {
  test("Table containing Table rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const inner = {
      property: { control: "Table", id: "Table-02", title: [{ text: "inner", lang: "zh_CN" }] },
      config: { table: { print_format: 0, children: [] } },
    };
    const outer = {
      property: { control: "Table", id: "Table-01", title: [{ text: "outer", lang: "zh_CN" }] },
      config: { table: { print_format: 0, children: [inner] } },
    };
    expect(
      inputSchema.safeParse({
        template_name: [{ text: "x", lang: "zh_CN" }],
        template_content: { controls: [outer] },
      }).success,
    ).toBe(false);
  });

  test("Table containing Vacation rejected", () => {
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
      inputSchema.safeParse({
        template_name: [{ text: "x", lang: "zh_CN" }],
        template_content: { controls: [tbl] },
      }).success,
    ).toBe(false);
  });

  test("Table containing Attendance rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const att = {
      property: { control: "Attendance", id: "Attendance-01", title: [{ text: "出差", lang: "zh_CN" }] },
      config: {
        attendance: {
          type: 3,
          date_range: { type: "halfday", official_holiday: 0, perday_duration: 28800 },
        },
      },
    };
    const tbl = {
      property: { control: "Table", id: "Table-01", title: [{ text: "t", lang: "zh_CN" }] },
      config: { table: { print_format: 0, children: [att] } },
    };
    expect(
      inputSchema.safeParse({
        template_name: [{ text: "x", lang: "zh_CN" }],
        template_content: { controls: [tbl] },
      }).success,
    ).toBe(false);
  });

  test("Table with non-Table child (Text) accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const child = {
      property: { control: "Text", id: "Text-02", title: [{ text: "c", lang: "zh_CN" }] },
      config: {},
    };
    const tbl = {
      property: { control: "Table", id: "Table-01", title: [{ text: "t", lang: "zh_CN" }] },
      config: { table: { print_format: 1, children: [child] } },
    };
    expect(
      inputSchema.safeParse({
        template_name: [{ text: "x", lang: "zh_CN" }],
        template_content: { controls: [tbl] },
      }).success,
    ).toBe(true);
  });
});

describe("approval_create_template — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50020, "bad");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 50020);
  });

  test("U6: catalogued 301086 (invalid template data) gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(301086, "invalid");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 301086);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U6: catalogued 301088 (template-name duplicate)", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(301088, "dup");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 301088);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(9999, "odd");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 9999);
    expect(res.content[0]?.text).toContain("odd");
  });
});
