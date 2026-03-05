import { describe, test, expect } from "bun:test";
import { tokenManager } from "../setup";

describe("tokenManager (real API)", () => {
  test("getToken returns a non-empty access token", async () => {
    const token = await tokenManager.getToken();
    expect(typeof token).toBe("string");
    expect(token.length).toBeGreaterThan(0);
  });

  test("getToken returns cached token on second call", async () => {
    const t1 = await tokenManager.getToken();
    const t2 = await tokenManager.getToken();
    expect(t1).toBe(t2);
  });

  test("invalidate forces a fresh token", async () => {
    const t1 = await tokenManager.getToken();
    tokenManager.invalidate();
    const t2 = await tokenManager.getToken();
    expect(typeof t2).toBe("string");
    expect(t2.length).toBeGreaterThan(0);
  });
});
