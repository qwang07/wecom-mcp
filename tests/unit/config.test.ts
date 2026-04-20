import { describe, test, expect } from "bun:test";
import { loadConfig } from "../../src/config";

describe("loadConfig", () => {
  test("returns config when both env vars are set", () => {
    const env = {
      WECOM_CORP_ID: "corp123",
      WECOM_CORP_SECRET: "secret456",
    };
    const config = loadConfig(env);
    expect(config).toEqual({
      corpId: "corp123",
      corpSecret: "secret456",
    });
  });

  test("throws when WECOM_CORP_ID is missing", () => {
    const env = { WECOM_CORP_SECRET: "secret456" };
    expect(() => loadConfig(env)).toThrow("WECOM_CORP_ID");
  });

  test("throws when WECOM_CORP_SECRET is missing", () => {
    const env = { WECOM_CORP_ID: "corp123" };
    expect(() => loadConfig(env)).toThrow("WECOM_CORP_SECRET");
  });

  test("throws when both env vars are missing", () => {
    expect(() => loadConfig({})).toThrow();
  });
});
