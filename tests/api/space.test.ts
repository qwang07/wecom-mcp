import { describe, test, expect, afterAll } from "bun:test";
import { spaceApi, ADMIN_USERID } from "../setup";

describe("spaceApi (real API)", () => {
  let spaceid: string;

  afterAll(async () => {
    try {
      if (spaceid) {
        await spaceApi.dismiss({ spaceid });
      }
    } catch {
      // best-effort cleanup
    }
  });

  test("create -> info -> rename -> dismiss lifecycle", async () => {
    // create
    const createResult = await spaceApi.create({
      space_name: "test-space-api",
      auth_info: [{ type: 1, userid: ADMIN_USERID, auth: 7 }],
    });
    spaceid = createResult.spaceid;
    expect(spaceid).toBeTruthy();

    // info
    const infoResult = await spaceApi.info({ spaceid });
    expect(infoResult.space_info.spaceid).toBe(spaceid);
    expect(infoResult.space_info.space_name).toBe("test-space-api");

    // rename
    const renameResult = await spaceApi.rename({
      spaceid,
      space_name: "test-space-api-renamed",
    });
    expect(renameResult.errcode).toBe(0);

    // verify rename
    const infoAfterRename = await spaceApi.info({ spaceid });
    expect(infoAfterRename.space_info.space_name).toBe("test-space-api-renamed");

    // dismiss
    const dismissResult = await spaceApi.dismiss({ spaceid });
    expect(dismissResult.errcode).toBe(0);
    spaceid = ""; // cleared, no need for afterAll cleanup
  });
});
