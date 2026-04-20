import { describe, test, expect } from "bun:test";
import { registerContactTools } from "../../../../src/modules/contact/tools/contact-tools";
import { WeComApiError } from "../../../../src/errors";
import type { DepartmentApi } from "../../../../src/modules/contact/api/department";
import type { ContactListDepartmentsResponse } from "../../../../src/modules/contact/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubDepartmentApi,
  stubUserApi,
  type ToolView,
} from "../../support/contact-test-helpers";
import fixture from "../../../fixtures/contact/list_departments.success.json";

const canonicalResponse = fixture as ContactListDepartmentsResponse;

function registerAndGet(api: DepartmentApi): ToolView {
  const server = makeServer();
  registerContactTools(server, api, stubUserApi({}));
  return getRegisteredTool(server, "contact_list_departments");
}
const stubApi = (listDepartments: DepartmentApi["listDepartments"]) =>
  stubDepartmentApi({ listDepartments });

describe("contact_list_departments — U1 success", () => {
  test("valid input (id omitted) returns spec-canonical department tree", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({});
    assertMcpSuccess(res, (data: ContactListDepartmentsResponse) => {
      expect(data.department).toHaveLength(3);
      expect(data.department[0]?.id).toBe(1);
      expect(data.department[1]?.parentid).toBe(1);
    });
  });

  test("forwards id when provided", async () => {
    const calls: Array<{ id?: number }> = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ id: 2 });
    expect(calls[0]?.id).toBe(2);
  });

  test("forwards undefined id when omitted (app-visible root)", async () => {
    const calls: Array<{ id?: number }> = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({});
    expect(calls[0]?.id).toBeUndefined();
  });
});

describe("contact_list_departments — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("contact_list_departments — U2/U3 zod input validation", () => {
  test("id non-number rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ id: "1" }).success).toBe(false);
  });

  test("id negative rejected (nonnegative)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ id: -1 }).success).toBe(false);
  });

  test("id non-integer rejected (int)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ id: 1.5 }).success).toBe(false);
  });

  test("empty object accepted (id optional)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({}).success).toBe(true);
  });

  test("id=0 accepted (nonnegative boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ id: 0 }).success).toBe(true);
  });
});

describe("contact_list_departments — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50010, "bad dept");
      }),
    );
    const res = await call({ id: 999 });
    assertMcpError(res, 50010);
  });

  test("U6: catalogued errcode 60011 (no permission) gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(60011, "no privilege");
      }),
    );
    const res = await call({ id: 1 });
    assertMcpError(res, 60011);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(777, "mystery");
      }),
    );
    const res = await call({});
    assertMcpError(res, 777);
    expect(res.content[0]?.text).toContain("mystery");
  });
});
