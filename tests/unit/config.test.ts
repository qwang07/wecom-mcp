import { describe, test, expect } from "bun:test";
import { SERVER_VERSION, loadConfig } from "../../src/config";
import pkg from "../../package.json";

describe("SERVER_VERSION", () => {
  // Guards the drift that shipped 0.2.1 to npm while the MCP handshake still
  // advertised 0.2.0. Bumping package.json alone must fail this test.
  test("matches package.json version", () => {
    expect(SERVER_VERSION).toBe(pkg.version);
  });
});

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
