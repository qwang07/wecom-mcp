import { describe, test, expect } from "bun:test";
import { registerPermissionTools } from "../../../../src/modules/drive/tools/permission-tools";
import { WeComApiError } from "../../../../src/errors";
import type { PermissionApi } from "../../../../src/modules/drive/api/permission";
import type {
  SpaceSettingRequest,
  WeComBaseResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubPermissionApi,
  type ToolView,
} from "../../support/drive-test-helpers";

function registerAndGet(api: PermissionApi): ToolView {
  const server = makeServer();
  registerPermissionTools(server, api);
  return getRegisteredTool(server, "drive_update_space_setting");
}
const stubApi = (spaceSetting: PermissionApi["spaceSetting"]) =>
  stubPermissionApi({ spaceSetting });

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };

describe("drive_update_space_setting — U1 success (PATCH semantics)", () => {
  test("spaceid alone accepted — omitted fields retain prior values", async () => {
    const calls: SpaceSettingRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ spaceid: "s1" });
    assertMcpSuccess(res);
    expect(calls[0]?.spaceid).toBe("s1");
  });

  test("partial update forwards only provided fields", async () => {
    const calls: SpaceSettingRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    await call({ spaceid: "s1", enable_watermark: true });
    expect(calls[0]?.enable_watermark).toBe(true);
    expect(calls[0]?.share_url_no_approve).toBeUndefined();
  });

  test("full payload accepted", async () => {
    const calls: SpaceSettingRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    await call({
      spaceid: "s1",
      enable_watermark: false,
      enable_confidential_mode: true,
      share_url_no_approve: true,
      share_url_no_approve_default_auth: 2,
      default_file_scope: 2,
      ban_share_external: true,
    });
    expect(calls[0]?.enable_confidential_mode).toBe(true);
    expect(calls[0]?.share_url_no_approve_default_auth).toBe(2);
    expect(calls[0]?.default_file_scope).toBe(2);
    expect(calls[0]?.ban_share_external).toBe(true);
  });
});

describe("drive_update_space_setting — U2/U3 zod input validation", () => {
  test("U2: missing spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: enable_watermark non-boolean rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ spaceid: "s", enable_watermark: "yes" }).success,
    ).toBe(false);
  });

  test("U3: share_url_no_approve_default_auth outside {1,2,4,5,200} rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    for (const bad of [0, 3, 6, 100, 201]) {
      expect(
        inputSchema.safeParse({ spaceid: "s", share_url_no_approve_default_auth: bad })
          .success,
      ).toBe(false);
    }
  });

  test("U3: share_url_no_approve_default_auth accepts all 5 canonical values", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    for (const v of [1, 2, 4, 5, 200]) {
      expect(
        inputSchema.safeParse({ spaceid: "s", share_url_no_approve_default_auth: v })
          .success,
      ).toBe(true);
    }
  });

  test("U3: default_file_scope outside {1,2} rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: "s", default_file_scope: 0 }).success).toBe(
      false,
    );
    expect(inputSchema.safeParse({ spaceid: "s", default_file_scope: 3 }).success).toBe(
      false,
    );
  });

  test("U3: default_file_scope accepts 1 and 2", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ spaceid: "s", default_file_scope: 1 }).success).toBe(
      true,
    );
    expect(inputSchema.safeParse({ spaceid: "s", default_file_scope: 2 }).success).toBe(
      true,
    );
  });
});

describe("drive_update_space_setting — UI-only fields are NOT accepted (removed from shape)", () => {
  test("add_member_only_admin, enable_share_url, etc. not in schema (stripped if sent)", async () => {
    const calls: SpaceSettingRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    // If user passes UI-only fields, they must not leak through to the API.
    await call({
      spaceid: "s1",
      enable_watermark: true,
      add_member_only_admin: true, // UI-only, must not reach API
      enable_share_url: true, // UI-only, must not reach API
    } as unknown as SpaceSettingRequest);
    const forwarded = calls[0] as unknown as Record<string, unknown>;
    expect(forwarded.add_member_only_admin).toBeUndefined();
    expect(forwarded.enable_share_url).toBeUndefined();
    expect(forwarded.enable_watermark).toBe(true);
  });
});

describe("drive_update_space_setting — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50100, "forbidden");
      }),
    );
    const res = await call({ spaceid: "s", enable_watermark: true });
    assertMcpError(res, 50100);
  });

  test("U6: catalogued errcode 640016 (watermark unsupported) gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(640016, "not supported");
      }),
    );
    const res = await call({ spaceid: "s", enable_watermark: true });
    assertMcpError(res, 640016);
    expect(res.content[0]?.text).toContain("Suggestion");
    expect(res.content[0]?.text).toContain("Professional");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(888, "peculiar");
      }),
    );
    const res = await call({ spaceid: "s" });
    assertMcpError(res, 888);
    expect(res.content[0]?.text).toContain("peculiar");
  });
});
