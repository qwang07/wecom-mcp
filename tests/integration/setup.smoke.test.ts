import { describe, expect, test } from "bun:test";
import {
  createApprovalClient,
  createContactClient,
  createDocClient,
  createDriveClient,
  createTestTokenManager,
  TEST_CONSTANTS,
} from "./setup";

describe("integration setup smoke", () => {
  test("createTestTokenManager constructs without error", () => {
    const tm = createTestTokenManager();
    expect(typeof tm.getToken).toBe("function");
    expect(typeof tm.invalidate).toBe("function");
  });

  test("createTestTokenManager returns a cached instance", () => {
    expect(createTestTokenManager()).toBe(createTestTokenManager());
  });

  test("per-module client factories return ApiClient with post/get", () => {
    for (const make of [
      createContactClient,
      createApprovalClient,
      createDriveClient,
      createDocClient,
    ]) {
      const c = make();
      expect(typeof c.post).toBe("function");
      expect(typeof c.get).toBe("function");
    }
  });

  test("TEST_CONSTANTS shape is correct", () => {
    expect(typeof TEST_CONSTANTS.ADMIN_USERID).toBe("string");
    expect(typeof TEST_CONSTANTS.TEST_USERID).toBe("string");
    expect(typeof TEST_CONSTANTS.TEST_DEPARTMENT_ID).toBe("number");
    expect(typeof TEST_CONSTANTS.TEST_APPROVAL_TEMPLATE_ID).toBe("string");
  });
});
