#!/usr/bin/env bun
/**
 * Seed the approval template cache with an existing WeCom template_id.
 *
 * Useful when you have templates that already exist in WeCom (created via
 * admin UI or prior tool runs) and want them to appear under
 * wecom-approval://templates immediately — without spinning up the MCP
 * server + LLM client.
 *
 * Each template_id passed on the CLI is fetched via approval_get_template
 * and the response is written to ~/.wecom-mcp/<corp_id>/approval-templates.json
 * via the same recordFetch() write-through the live tool uses.
 *
 * Usage:
 *   bun run scripts/cache-template.ts <template_id> [<template_id> ...]
 *
 * Example:
 *   bun run scripts/cache-template.ts 3WaSj5h8oMo5M... AnotherId456...
 */
import { homedir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/config";
import { createTokenManager } from "../src/auth/token-manager";
import { APPROVAL_BASE_URL, createApiClient } from "../src/api/client";
import { createTemplateApi } from "../src/modules/approval/api/template";
import { createTemplateCache } from "../src/modules/approval/cache";
import { WeComApiError } from "../src/errors";

const ids = process.argv.slice(2).filter((a) => a && !a.startsWith("-"));
if (ids.length === 0) {
  console.error(
    "Usage: bun run scripts/cache-template.ts <template_id> [<template_id> ...]",
  );
  process.exit(2);
}

const config = loadConfig();
const tm = createTokenManager(config);
const client = createApiClient(tm, { baseUrl: APPROVAL_BASE_URL });
const templateApi = createTemplateApi(client);
const cache = createTemplateCache({
  corpId: config.corpId,
  cacheDir: join(homedir(), ".wecom-mcp"),
});

console.log(
  `[cache-template] corp=${config.corpId} ids=${ids.length} cache=${join(homedir(), ".wecom-mcp", config.corpId, "approval-templates.json")}\n`,
);

let failures = 0;
for (const template_id of ids) {
  process.stdout.write(`[${template_id}] fetching... `);
  try {
    const res = await templateApi.getTemplateDetail({ template_id });
    const names = (res as {
      template_detail?: { template_names?: Array<{ lang: string; text: string }> };
    }).template_detail?.template_names ?? [];
    const nameZh = names.find((n) => n.lang === "zh_CN")?.text ?? names[0]?.text;
    await cache.recordFetch({
      template_id,
      ...(nameZh !== undefined && { name_from_api: nameZh }),
      definition: res,
    });
    console.log(`✓ cached as "${nameZh ?? "(no zh_CN name)"}"`);
  } catch (err) {
    failures++;
    const msg =
      err instanceof WeComApiError
        ? `WeComApiError ${err.errcode}: ${err.errmsg}`
        : err instanceof Error
          ? err.message
          : String(err);
    console.log(`✗ ${msg}`);
  }
}

console.log("\n=== Summary ===");
const all = await cache.list();
console.log(`Cache now has ${all.length} total template(s):`);
for (const e of all) {
  const tag = e.definition ? "full" : "metadata-only";
  console.log(`  - ${e.template_id} / ${e.name_from_api ?? e.name ?? "(unnamed)"} [${tag}]`);
}

if (failures > 0) process.exit(1);
