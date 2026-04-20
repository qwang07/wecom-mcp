import { describe, test, expect } from "bun:test";
import { registerContactTools } from "../../../../src/modules/contact/tools/contact-tools";
import { WeComApiError } from "../../../../src/errors";
import type { UserApi } from "../../../../src/modules/contact/api/user";
import type {
  ContactGetUserRequest,
  ContactGetUserResponse,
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
import fixture from "../../../fixtures/contact/get_user.success.json";

const canonicalResponse = fixture as ContactGetUserResponse;

function registerAndGet(api: UserApi): ToolView {
  const server = makeServer();
  registerContactTools(server, stubDepartmentApi({}), api);
  return getRegisteredTool(server, "contact_get_user");
}
const stubApi = (getUser: UserApi["getUser"]) => stubUserApi({ getUser });

describe("contact_get_user — U1 success", () => {
  test("valid input returns user profile (privacy stripped)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ userid: "u-alice" });
    assertMcpSuccess(res, (data: ContactGetUserResponse) => {
      expect(data.userid).toBe("u-alice");
      expect(data.name).toBe("Alice");
      expect(data.status).toBe(1);
    });
  });

  test("forwards userid to api.getUser", async () => {
    const calls: ContactGetUserRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ userid: "u-bob" });
    expect(calls[0]?.userid).toBe("u-bob");
  });
});

describe("contact_get_user — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("contact_get_user — P1/P2 privacy stripping", () => {
  test("P1: all 14 privacy fields stripped from flat response", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ userid: "u-alice" });
    assertMcpSuccess(res, (data: ContactGetUserResponse) => {
      const rec = data as unknown as Record<string, unknown>;
      for (const field of USER_PRIVACY_FIELDS) {
        expect(rec[field]).toBeUndefined();
      }
    });
  });

  test("P2: assert exact absence of each USER_PRIVACY_FIELDS key by name", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ userid: "u-alice" });
    assertMcpSuccess(res, (data: ContactGetUserResponse) => {
      const rec = data as unknown as Record<string, unknown>;
      expect("mobile" in rec).toBe(false);
      expect("email" in rec).toBe(false);
      expect("biz_mail" in rec).toBe(false);
      expect("avatar" in rec).toBe(false);
      expect("thumb_avatar" in rec).toBe(false);
      expect("gender" in rec).toBe(false);
      expect("qr_code" in rec).toBe(false);
      expect("address" in rec).toBe(false);
      expect("position" in rec).toBe(false);
      expect("telephone" in rec).toBe(false);
      expect("alias" in rec).toBe(false);
      expect("extattr" in rec).toBe(false);
      expect("external_position" in rec).toBe(false);
      expect("external_profile" in rec).toBe(false);
    });
  });

  test("non-privacy fields preserved (userid / name / department / status / errcode / errmsg)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ userid: "u-alice" });
    assertMcpSuccess(res, (data: ContactGetUserResponse) => {
      expect(data.userid).toBe("u-alice");
      expect(data.name).toBe("Alice");
      expect(data.department).toEqual([1, 2]);
      expect(data.is_leader_in_dept).toEqual([0, 1]);
      expect(data.direct_leader).toEqual(["u-bob"]);
      expect(data.main_department).toBe(1);
      expect(data.status).toBe(1);
      expect(data.errcode).toBe(0);
      expect(data.errmsg).toBe("ok");
    });
  });

  test("stripping does NOT mutate upstream response", async () => {
    const upstream = structuredClone(canonicalResponse);
    expect((upstream as unknown as Record<string, unknown>).mobile).toBe("13800000000");
    const { call } = registerAndGet(stubApi(async () => upstream));
    await call({ userid: "u-alice" });
    expect((upstream as unknown as Record<string, unknown>).mobile).toBe("13800000000");
  });
});

describe("contact_get_user — U2/U3 zod input validation", () => {
  test("U2: missing userid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: empty userid rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ userid: "" }).success).toBe(false);
  });

  test("U3: userid > 64 chars rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ userid: "a".repeat(65) }).success).toBe(false);
  });

  test("U3: userid = 64 chars accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ userid: "a".repeat(64) }).success).toBe(true);
  });

  test("U3: userid non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ userid: 123 }).success).toBe(false);
  });
});

describe("contact_get_user — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50030, "not found");
      }),
    );
    const res = await call({ userid: "u-unknown" });
    assertMcpError(res, 50030);
  });

  test("U6: catalogued errcode 60111 (userid not found) gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(60111, "userid not found");
      }),
    );
    const res = await call({ userid: "u-ghost" });
    assertMcpError(res, 60111);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(444, "quirky");
      }),
    );
    const res = await call({ userid: "u-alice" });
    assertMcpError(res, 444);
    expect(res.content[0]?.text).toContain("quirky");
  });
});
