#!/usr/bin/env bun
/**
 * Step 1 smoke: verify token acquisition against live WeCom.
 * Just calls /gettoken once and prints status. No tool invocations.
 */
import { loadConfig } from "../src/config";
import { createTokenManager } from "../src/auth/token-manager";

const config = loadConfig();
console.log(`[check-token] corp_id=${config.corpId}`);
console.log(`[check-token] admin_userid=${config.adminUserid ?? "<not set>"}`);
console.log(`[check-token] secret length=${config.corpSecret.length}`);

const tm = createTokenManager(config);
try {
  const token = await tm.getToken();
  console.log(`[check-token] ✓ token acquired (length=${token.length})`);
} catch (err) {
  console.error(`[check-token] ✗ failed:`, err);
  process.exit(1);
}
