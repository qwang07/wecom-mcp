import { describe, test, expect } from "bun:test";
import { registerContactTools } from "../../../../src/modules/contact/tools/contact-tools";
import { WeComApiError } from "../../../../src/errors";
import type { UserApi } from "../../../../src/modules/contact/api/user";
import type {
  ContactListUsersRequest,
  ContactListUsersResponse,
} from "../../../../src/modules/contact/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import { USER_PRIVACY_FIELDS } from "../../../../src/util/privacy";
import {
  getRegisteredTool,
  makeServer,
  stubDepartmentApi,
  stubUserApi,
  type ToolView,
} from "../../support/contact-test-helpers";
import fixture from "../../../fixtures/contact/list_users.success.json";

const canonicalResponse = fixture as ContactListUsersResponse;

function registerAndGet(api: UserApi): ToolView {
  const server = makeServer();
  registerContactTools(server, stubDepartmentApi({}), api);
  return getRegisteredTool(server, "contact_list_users");
}
const stubApi = (listUsers: UserApi["listUsers"]) => stubUserApi({ listUsers });

describe("contact_list_users — U1 success", () => {
  test("valid input returns user list (privacy stripped)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ department_id: 1 });
    assertMcpSuccess(res, (data: ContactListUsersResponse) => {
      expect(data.userlist).toHaveLength(2);
      expect(data.userlist[0]?.userid).toBe("u-alice");
      expect(data.userlist[0]?.name).toBe("Alice");
    });
  });

  test("forwards department_id to api.listUsers", async () => {
    const calls: ContactListUsersRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ department_id: 42 });
    expect(calls[0]?.department_id).toBe(42);
  });
});

describe("contact_list_users — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("contact_list_users — P1/P2 privacy stripping", () => {
  test("P1: WeCom returns all 14 privacy fields → handler strips ALL of them", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ department_id: 1 });
    assertMcpSuccess(res, (data: ContactListUsersResponse) => {
      for (const user of data.userlist) {
        const rec = user as unknown as Record<string, unknown>;
        for (const field of USER_PRIVACY_FIELDS) {
          expect(rec[field]).toBeUndefined();
        }
      }
    });
  });

  test("P2: assert exact absence of each USER_PRIVACY_FIELDS key by name", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ department_id: 1 });
    assertMcpSuccess(res, (data: ContactListUsersResponse) => {
      // Alice fixture has all 14 privacy fields populated
      const alice = data.userlist[0] as unknown as Record<string, unknown>;
      expect(alice).toBeDefined();
      expect("mobile" in alice).toBe(false);
      expect("email" in alice).toBe(false);
      expect("biz_mail" in alice).toBe(false);
      expect("avatar" in alice).toBe(false);
      expect("thumb_avatar" in alice).toBe(false);
      expect("gender" in alice).toBe(false);
      expect("qr_code" in alice).toBe(false);
      expect("address" in alice).toBe(false);
      expect("position" in alice).toBe(false);
      expect("telephone" in alice).toBe(false);
      expect("alias" in alice).toBe(false);
      expect("extattr" in alice).toBe(false);
      expect("external_position" in alice).toBe(false);
      expect("external_profile" in alice).toBe(false);
    });
  });

  test("non-privacy fields preserved after strip", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ department_id: 1 });
    assertMcpSuccess(res, (data: ContactListUsersResponse) => {
      const alice = data.userlist[0];
      expect(alice?.userid).toBe("u-alice");
      expect(alice?.name).toBe("Alice");
      expect(alice?.department).toEqual([1, 2]);
      expect(alice?.status).toBe(1);
      expect(alice?.is_leader_in_dept).toEqual([0, 1]);
    });
  });

  test("stripping does NOT mutate the upstream response (pure)", async () => {
    const upstream = structuredClone(canonicalResponse);
    const upstreamAlice = upstream.userlist[0] as unknown as Record<string, unknown>;
    expect(upstreamAlice.mobile).toBe("13800000000");
    const { call } = registerAndGet(stubApi(async () => upstream));
    await call({ department_id: 1 });
    // upstream unchanged
    expect(upstreamAlice.mobile).toBe("13800000000");
  });
});

describe("contact_list_users — U2/U3 zod input validation", () => {
  test("U2: missing department_id rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: department_id non-number rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ department_id: "1" }).success).toBe(false);
  });

  test("U3: department_id non-positive rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ department_id: 0 }).success).toBe(false);
    expect(inputSchema.safeParse({ department_id: -1 }).success).toBe(false);
  });

  test("U3: department_id non-integer rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ department_id: 1.5 }).success).toBe(false);
  });
});

describe("contact_list_users — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50020, "bad query");
      }),
    );
    const res = await call({ department_id: 1 });
    assertMcpError(res, 50020);
  });

  test("U6: catalogued errcode 60011 (no permission) gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(60011, "no privilege");
      }),
    );
    const res = await call({ department_id: 1 });
    assertMcpError(res, 60011);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(808, "weird");
      }),
    );
    const res = await call({ department_id: 1 });
    assertMcpError(res, 808);
    expect(res.content[0]?.text).toContain("weird");
  });
});
