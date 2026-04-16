import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { spaceApi, fileApi, permissionApi, ADMIN_USERID } from "../setup";

describe("permissionApi (real API)", () => {
  let spaceid: string;
  let fileid: string;

  beforeAll(async () => {
    const spaceResult = await spaceApi.create({ space_name: "test-permission-api", auth_info: [{ type: 1, userid: ADMIN_USERID, auth: 7 }] });
    spaceid = spaceResult.spaceid;

    const fileResult = await fileApi.create({
      spaceid,
      fatherid: spaceid,
      file_type: 3,
      file_name: "test-perm-doc",
    });
    fileid = fileResult.fileid;
  });

  afterAll(async () => {
    try {
      if (spaceid) {
        await spaceApi.dismiss({ spaceid });
      }
    } catch {
      // best-effort cleanup
    }
  });

  test("spaceSetting updates space settings", async () => {
    const result = await permissionApi.spaceSetting({
      spaceid,
      add_member_only_admin: true,
    });
    expect(result.errcode).toBe(0);
  });

  test("filePermission returns permission info", async () => {
    const result = await permissionApi.filePermission({ fileid });
    expect(result.share_range).toBeDefined();
    expect(result.secure_setting).toBeDefined();
    expect(result.inherit_father_auth).toBeDefined();
  });

  test("fileShare returns share URL", async () => {
    const result = await permissionApi.fileShare({ fileid });
    expect(result.share_url).toBeTruthy();
  });
});
