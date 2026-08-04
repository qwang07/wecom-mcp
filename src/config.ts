/**
 * Version advertised to MCP clients during handshake. MUST stay in sync with
 * package.json "version" — `tests/unit/config.test.ts` asserts this, because
 * the two drifted silently once (published 0.2.1 while advertising 0.2.0).
 * Not imported from package.json directly: that file sits outside tsconfig's
 * `rootDir: src`, so importing it breaks `tsc --noEmit` and declaration output.
 */
export const SERVER_VERSION = "0.3.0";

export interface WeComConfig {
  readonly corpId: string;
  readonly corpSecret: string;
  readonly adminUserid?: string;
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env
): WeComConfig {
  const corpId = env.WECOM_CORP_ID;
  const corpSecret = env.WECOM_CORP_SECRET;

  const missing: string[] = [];
  if (!corpId) missing.push("WECOM_CORP_ID");
  if (!corpSecret) missing.push("WECOM_CORP_SECRET");

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }

  return {
    corpId: corpId!,
    corpSecret: corpSecret!,
    adminUserid: env.WECOM_ADMIN_USERID,
  };
}
