#!/usr/bin/env bun
/**
 * Remove approval template entries from the local MCP cache.
 *
 * Use after manually deleting templates from the WeCom admin UI —
 * WeCom has no delete_template API, so the cache must be purged
 * separately. This script does NOT contact WeCom; it only edits
 * ~/.wecom-mcp/<corp_id>/approval-templates.json.
 *
 * Usage:
 *   bun run scripts/uncache-template.ts <template_id> [<template_id> ...]
 *
 * Example:
 *   bun run scripts/uncache-template.ts 3WaSj5h8oMo5M...
 *
 * Equivalent MCP-side workflow: call the approval_evict_template_cache
 * tool from any MCP client (the LLM can do this conversationally).
 */
import { homedir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/config";
import { createTemplateCache } from "../src/modules/approval/cache";

const ids = process.argv.slice(2).filter((a) => a && !a.startsWith("-"));
if (ids.length === 0) {
  console.error(
    "Usage: bun run scripts/uncache-template.ts <template_id> [<template_id> ...]",
  );
  process.exit(2);
}

const config = loadConfig();
const cache = createTemplateCache({
  corpId: config.corpId,
  cacheDir: join(homedir(), ".wecom-mcp"),
});

console.log(
  `[uncache-template] corp=${config.corpId} ids=${ids.length} cache=${join(homedir(), ".wecom-mcp", config.corpId, "approval-templates.json")}\n`,
);

const before = await cache.list();
console.log(`Cache before: ${before.length} entries`);

for (const template_id of ids) {
  const existed = await cache.evict(template_id);
  console.log(
    existed
      ? `  ✓ removed ${template_id}`
      : `  - skipped ${template_id} (not in cache)`,
  );
}

const after = await cache.list();
console.log(`\nCache after: ${after.length} entries`);
for (const e of after) {
  const tag = e.definition ? "full" : "metadata-only";
  console.log(`  - ${e.template_id} / ${e.name_from_api ?? e.name ?? "(unnamed)"} [${tag}]`);
}
