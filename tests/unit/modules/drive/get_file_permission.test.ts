import { describe, test, expect } from "bun:test";
import { registerPermissionTools } from "../../../../src/modules/drive/tools/permission-tools";
import { WeComApiError } from "../../../../src/errors";
import type { PermissionApi } from "../../../../src/modules/drive/api/permission";
import type { FilePermissionResponse } from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import fileFixture from "../../../fixtures/drive/file_permission_file.success.json";
import folderFixture from "../../../fixtures/drive/file_permission_folder.success.json";
import {
  getRegisteredTool,
  makeServer,
  stubPermissionApi,
  type ToolView,
} from "../../support/drive-test-helpers";

function registerAndGet(api: PermissionApi): ToolView {
  const server = makeServer();
  registerPermissionTools(server, api);
  return getRegisteredTool(server, "drive_get_file_permission");
}
const stubApi = (filePermission: PermissionApi["filePermission"]) =>
  stubPermissionApi({ filePermission });

const fileResponse = fileFixture as FilePermissionResponse;
const folderResponse = folderFixture as FilePermissionResponse;

describe("drive_get_file_permission — U1 success: file response shape", () => {
  test("returns share_range, secure_setting, inherit_father_auth, watermark, file_member_list, co_auth_list", async () => {
    const { call } = registerAndGet(stubApi(async () => fileResponse));
    const res = await call({ fileid: "f-1" });
    assertMcpSuccess(res, (data: FilePermissionResponse) => {
      expect(data.share_range.enable_corp_internal).toBe(true);
      expect(data.share_range.corp_internal_auth).toBe(1);
      expect(data.share_range.corp_external_auth).toBe(255);
      expect(data.secure_setting.enable_readonly_copy).toBe(true);
      expect(data.inherit_father_auth.inherit).toBe(true);
      expect(data.inherit_father_auth.auth_list).toHaveLength(1);
      expect(data.file_member_list).toHaveLength(2);
      expect(data.co_auth_list).toHaveLength(1);
      expect(data.watermark.text).toBe("CONFIDENTIAL");
      expect(data.watermark.margin_type).toBe(1);
      expect(data.watermark.show_text).toBe(true);
      // folder-only field absent on file response
      expect(data.member_list).toBeUndefined();
    });
  });
});

describe("drive_get_file_permission — U1 success: folder response shape", () => {
  test("returns member_list instead of file_member_list; no co_auth_list", async () => {
    const { call } = registerAndGet(stubApi(async () => folderResponse));
    const res = await call({ fileid: "folder-1" });
    assertMcpSuccess(res, (data: FilePermissionResponse) => {
      expect(data.member_list).toHaveLength(2);
      expect(data.file_member_list).toBeUndefined();
      expect(data.co_auth_list).toBeUndefined();
      expect(data.inherit_father_auth.inherit).toBe(false);
      expect(data.inherit_father_auth.auth_list).toHaveLength(0);
      expect(data.watermark.text).toBe("");
    });
  });
});

describe("drive_get_file_permission — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => fileResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("drive_get_file_permission — corp_internal_auth/corp_external_auth typed as number (not enum)", () => {
  test("accepts opaque corp_internal_auth=2 (value in docs without explanation)", async () => {
    const custom: FilePermissionResponse = {
      ...folderResponse,
      share_range: { ...folderResponse.share_range, corp_internal_auth: 2 },
    };
    const { call } = registerAndGet(stubApi(async () => custom));
    const res = await call({ fileid: "folder-1" });
    assertMcpSuccess(res, (data: FilePermissionResponse) => {
      expect(data.share_range.corp_internal_auth).toBe(2);
    });
  });
});

describe("drive_get_file_permission — U2/U3 zod input validation", () => {
  test("U2: missing fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => fileResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: non-string fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => fileResponse));
    expect(inputSchema.safeParse({ fileid: 7 }).success).toBe(false);
  });
});

describe("drive_get_file_permission — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50160, "access denied");
      }),
    );
    const res = await call({ fileid: "x" });
    assertMcpError(res, 50160);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ fileid: "x" });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(424, "peculiar");
      }),
    );
    const res = await call({ fileid: "x" });
    assertMcpError(res, 424);
    expect(res.content[0]?.text).toContain("peculiar");
  });
});
