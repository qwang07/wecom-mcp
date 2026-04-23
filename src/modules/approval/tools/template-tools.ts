import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import {
  TemplateContentFieldSchema,
  TemplateNameFieldSchema,
} from "../../../schemas/approval";
import type { TemplateApi } from "../api/template";
import type { TemplateCache } from "../cache";

/**
 * Pick a human-readable name from the incoming LangText[] for cache storage.
 * Prefers zh_CN, falls back to first entry's text.
 */
function nameFromRequest(
  template_name: ReadonlyArray<{ lang: string; text: string }>,
): string {
  const zh = template_name.find((t) => t.lang === "zh_CN");
  return (zh ?? template_name[0])?.text ?? "";
}

/**
 * Cache writes are best-effort. If filesystem is full, permissions break,
 * or any other I/O failure occurs AFTER the WeCom API already succeeded,
 * we MUST NOT propagate — the LLM would see "tool failed" and retry,
 * creating a duplicate template. Instead, log to stderr and continue.
 */
async function safeCacheWrite(
  label: string,
  template_id: string,
  write: () => Promise<void>,
): Promise<void> {
  try {
    await write();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // stderr so MCP stdio transport doesn't corrupt protocol on stdout.
    console.error(
      `[approval-cache] WARN: ${label} failed for template_id=${template_id}: ${msg}. Cache may be stale; API call itself succeeded.`,
    );
  }
}

export function registerTemplateTools(
  server: McpServer,
  templateApi: TemplateApi,
  cache: TemplateCache,
): void {
  server.registerTool(
    "approval_create_template",
    {
      description:
        "Create a new WeCom approval template. Template becomes active immediately with default workflow configuration. All control types (Text/Number/Selector/Contact/File/Table/Vacation/Attendance etc.) can be composed. Constraints: template_name text <=40 chars; control title <=40 chars; placeholder <=80 chars; control id format <ControlType>-<suffix>; control id/title unique within template; only ONE Vacation OR Attendance control allowed; Table.children cannot contain Table/Vacation/Attendance. Read-only control types (Formula, PunchCorrection) are rejected. On success, the returned template_id is also cached locally and becomes enumerable via the wecom-approval://templates MCP resource — LLMs in future sessions can discover this template without the user repeating its id.",
      inputSchema: {
        template_name: TemplateNameFieldSchema.describe(
          "Multilingual template name (each text <=40 chars; at least 1 LangText required)",
        ),
        template_content: TemplateContentFieldSchema.describe(
          "Controls list (ordered, non-empty)",
        ),
      },
    },
    wrapToolHandler(async (args) => {
      const res = await templateApi.createTemplate({
        template_name: args.template_name,
        template_content: args.template_content,
      });
      // Write-through: cache new template. Best-effort — do not fail the
      // tool if cache write breaks (the API call already succeeded).
      await safeCacheWrite("recordCreate", res.template_id, () =>
        cache.recordCreate({
          template_id: res.template_id,
          name: nameFromRequest(args.template_name),
        }),
      );
      return res;
    }),
  );

  server.registerTool(
    "approval_get_template",
    {
      description:
        "Get the full definition of a WeCom approval template — controls, options, admin-configured extras (op_relations / vacation_list / stat_field / exp_type, Formula). This is the primary discovery tool: call it before approval_apply_event to learn control IDs, option keys, vacation_list IDs. Read-side control definitions differ from write-side: Selector option values are LangText[] (arrays); Vacation controls carry vacation_list; Attendance allows type=1; Formula variant is read-only. Response is passed through raw so new WeCom server-side fields and future control variants flow through without being dropped. Write-through: the definition is cached under wecom-approval://templates/{template_id} for cross-session reuse.",
      inputSchema: {
        template_id: z.string().min(1).describe("Template ID to fetch"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler(async (args) => {
      const res = await templateApi.getTemplateDetail({ template_id: args.template_id });
      // Extract canonical server-side name for cache storage.
      // GetTemplateResponse has template_names at the RESPONSE ROOT
      // (verified live 2026-04-23; no template_detail wrapper — see T-D.11).
      const names = res.template_names ?? [];
      const nameZh = names.find((t) => t.lang === "zh_CN")?.text ?? names[0]?.text;
      await safeCacheWrite("recordFetch", args.template_id, () =>
        cache.recordFetch({
          template_id: args.template_id,
          ...(nameZh !== undefined && { name_from_api: nameZh }),
          definition: res,
        }),
      );
      return res;
    }),
  );

  server.registerTool(
    "approval_update_template",
    {
      description:
        "Update an existing WeCom approval template's name and/or controls. Only templates created by the calling app can be updated. All constraints from approval_create_template apply identically. Fails with errcode 301115 when the template has a custom-print-format configured (API modification blocked). Fails with 301055 when attempting cross-app access. The cached name at wecom-approval://templates/{template_id} is refreshed on success.",
      inputSchema: {
        template_id: z
          .string()
          .min(1)
          .describe("ID of the template to update (must be one created by this app)"),
        template_name: TemplateNameFieldSchema.describe(
          "Multilingual template name (each text <=40 chars; at least 1 LangText required)",
        ),
        template_content: TemplateContentFieldSchema.describe(
          "Controls list (ordered, non-empty)",
        ),
      },
    },
    wrapToolHandler(async (args) => {
      const res = await templateApi.updateTemplate({
        template_id: args.template_id,
        template_name: args.template_name,
        template_content: args.template_content,
      });
      await safeCacheWrite("recordUpdate", args.template_id, () =>
        cache.recordUpdate({
          template_id: args.template_id,
          name: nameFromRequest(args.template_name),
        }),
      );
      return res;
    }),
  );

  server.registerTool(
    "approval_evict_template_cache",
    {
      description:
        "Remove a single approval template entry from the LOCAL MCP cache (wecom-approval://templates resource). Use after the user has manually deleted the template via the WeCom admin UI — WeCom does NOT expose a delete_template API, so this is the only way to keep the cache in sync. This is a LOCAL-ONLY operation: it does NOT touch the WeCom server, does NOT contact any WeCom endpoint, and CANNOT undo or recreate. Returns {existed: true} if a cached entry was removed, {existed: false} if the template_id was not in the cache (idempotent — calling twice is safe).",
      inputSchema: {
        template_id: z
          .string()
          .min(1)
          .describe(
            "Template ID to remove from the local cache. Format: WeCom template_id string (1+ chars).",
          ),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler(async (args) => {
      const existed = await cache.evict(args.template_id);
      return { existed };
    }),
  );
}
