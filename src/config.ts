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
