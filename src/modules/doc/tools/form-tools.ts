import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import { BATCH_LIMITS, chunkBatch } from "../../../util/batch";
import { alignToDayEnd, alignToDayStart } from "../../../util/time";
import type { FormApi } from "../api/form";
import type { FormCache } from "../cache";
import type { DocGetFormAnswerResponse, FormAnswer } from "../api/types";

/**
 * Safely extract `form_title` (a plain string) from a passthrough form_info
 * payload. Returns undefined if missing or not a string — cache writes
 * tolerate undefined.
 */
function extractFormTitle(formInfo: Record<string, unknown> | undefined): string | undefined {
  if (!formInfo) return undefined;
  const t = formInfo.form_title;
  return typeof t === "string" ? t : undefined;
}

/**
 * Cache writes are best-effort (I2 pattern from T-D.9). If the cache I/O
 * fails AFTER the WeCom API call succeeded, the LLM MUST still see the
 * success envelope — otherwise it retries and produces duplicates.
 */
async function safeCacheWrite(
  label: string,
  formid: string,
  write: () => Promise<void>,
): Promise<void> {
  try {
    await write();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(
      `[doc-form-cache] WARN: ${label} failed for formid=${formid}: ${msg}. Cache may be stale; API call itself succeeded.`,
    );
  }
}

export function registerFormTools(
  server: McpServer,
  formApi: FormApi,
  formCache: FormCache,
): void {
  server.registerTool(
    "doc_create_form",
    {
      description:
        "Create a new WeCom collection form. Returns formid (DISTINCT from docid — see ID taxonomy in doc_rename note; doc_get_info / doc_edit_content do NOT accept formid; forms have dedicated get/stat/answer endpoints). form_info shape (passthrough at MCP layer; WeCom validates server-side): form_title required; form_question.items[] up to 200; FormReplyType per question (1/2/3/5/9/10/11/14/15/16/17/18/19/22 — 14 values with gaps); for select/multi/dropdown (reply_type 2/3/15) option_item required; for image/file caps count<=9 size<=3000MB; FormSetting: when timed_repeat_info.enable=true fill_in_range REQUIRED; timed_finish vs timed_repeat_info mutually exclusive (repeat wins). Location pairing: omit both spaceid/fatherid for default location; if one provided the other must be too. Write-through: the new formid is cached locally and becomes enumerable via wecom-doc://forms.",
      inputSchema: {
        spaceid: z.string().optional().describe("Target space (paired with fatherid)"),
        fatherid: z
          .string()
          .optional()
          .describe("Parent folder (use spaceid for root; paired with spaceid)"),
        form_info: z
          .record(z.unknown())
          .describe(
            "FormInfo (passthrough): form_title + form_question.items[] (<=200) + optional form_setting; WeCom validates discriminated reply_type / setting shapes server-side",
          ),
      },
    },
    wrapToolHandler(async (args) => {
      const hasSpace = args.spaceid !== undefined;
      const hasFather = args.fatherid !== undefined;
      if (hasSpace !== hasFather) {
        throw new Error(
          `spaceid and fatherid must both be set or both omitted (got spaceid=${hasSpace}, fatherid=${hasFather})`,
        );
      }
      const res = await formApi.createForm({
        ...(args.spaceid !== undefined && { spaceid: args.spaceid }),
        ...(args.fatherid !== undefined && { fatherid: args.fatherid }),
        form_info: args.form_info,
      });
      const title = extractFormTitle(args.form_info);
      await safeCacheWrite("recordCreate", res.formid, () =>
        formCache.recordCreate({
          formid: res.formid,
          form_title: title ?? "",
        }),
      );
      return res;
    }),
  );

  server.registerTool(
    "doc_modify_form",
    {
      description:
        "Modify a WeCom collection form. Discriminated by oper: oper=1 replaces ALL questions (form_question.items[]) and patches form_title/form_desc/form_header (omitted = unchanged); oper=2 replaces form_setting. Don't mix questions and settings — use two separate calls. Mark deleted questions/options with status:2 (do NOT omit). Read/write asymmetry on fill_out_auth: create accepts {0,1,4} but oper=2 modify accepts only {0,1} (cannot set 4 family-school); forms created with fill_out_auth=4 cannot have it modified at all (server-enforced). form_info passthrough at MCP layer; WeCom validates discriminated shape per spec §4.4 lines 5487-5500. Write-through: on oper=1 success, cached form_title is refreshed when the payload contains a new form_title.",
      inputSchema: {
        oper: z
          .union([z.literal(1), z.literal(2)])
          .describe("1 = replace questions+title/desc/header; 2 = replace settings"),
        formid: z.string().min(1).describe("Form ID (from doc_create_form)"),
        form_info: z
          .record(z.unknown())
          .optional()
          .describe(
            "Discriminated by oper: oper=1 reads form_question/form_title/form_desc/form_header; oper=2 reads form_setting. Passthrough — server validates",
          ),
      },
    },
    wrapToolHandler(async (args) => {
      const res = await formApi.modifyForm({
        oper: args.oper,
        formid: args.formid,
        ...(args.form_info !== undefined && { form_info: args.form_info }),
      });
      // oper=1 may update title; oper=2 doesn't touch title.
      if (args.oper === 1) {
        const title = extractFormTitle(args.form_info);
        if (title !== undefined) {
          await safeCacheWrite("recordUpdate", args.formid, () =>
            formCache.recordUpdate({ formid: args.formid, form_title: title }),
          );
        }
      }
      return res;
    }),
  );

  server.registerTool(
    "doc_get_form_statistic",
    {
      description:
        "Get a WeCom form's submission statistics. Three operation modes via req_type: 1 = stats only (fill_cnt/fill_user_cnt/unfill_user_cnt); 2 = stats + submit_users[] with answer_id (feeds into doc_get_form_answer) — REQUIRES start_time + end_time (day-aligned Unix seconds in Asia/Shanghai tz; use alignToDayStart/alignToDayEnd — §2.8.6), paginated via cursor; 3 = stats + unfill_users[] — only meaningful when form.fill_out_auth ∈ {1,4}; paginated via cursor. repeated_id required (from doc_get_form_info.repeated_id; for non-repeating forms a single cycle still exists). limit ≤ 10000. Anonymous submissions (form with can_anonymous=true) produce FormSubmitUser entries with NO userid/tmp_external_userid/user_name — only submit_time + answer_id. Pagination: omit cursor on first page; follow response cursor until has_more=false.",
      inputSchema: {
        repeated_id: z
          .string()
          .min(1)
          .describe("Cycle ID from doc_get_form_info.repeated_id (required even for non-repeating forms)"),
        req_type: z
          .union([z.literal(1), z.literal(2), z.literal(3)])
          .describe("1 = stats only; 2 = stats + submit_users (needs start/end_time); 3 = stats + unfill_users"),
        start_time: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe("Unix seconds, day-aligned (00:00:00 Asia/Shanghai). REQUIRED when req_type=2"),
        end_time: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe("Unix seconds, day-aligned (23:59:59 Asia/Shanghai). REQUIRED when req_type=2"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(10_000)
          .optional()
          .describe("Pagination batch size (req_type=2|3); max 10000"),
        cursor: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe("Pagination cursor from previous response (req_type=2|3); omit on first page"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) => {
      if (args.req_type === 2) {
        if (args.start_time === undefined || args.end_time === undefined) {
          throw new Error(
            "start_time and end_time are REQUIRED when req_type=2 (day-aligned Unix seconds)",
          );
        }
        if (args.start_time >= args.end_time) {
          throw new Error(
            `start_time must be earlier than end_time (got start_time=${args.start_time}, end_time=${args.end_time})`,
          );
        }
        // Day-alignment check (Asia/Shanghai tz, §2.8.6). start must be 00:00:00
        // and end must be 23:59:59 of their respective local days.
        if (alignToDayStart(args.start_time * 1000) !== args.start_time) {
          throw new Error(
            `start_time ${args.start_time} is not day-aligned to 00:00:00 Asia/Shanghai — use alignToDayStart`,
          );
        }
        if (alignToDayEnd(args.end_time * 1000) !== args.end_time) {
          throw new Error(
            `end_time ${args.end_time} is not day-aligned to 23:59:59 Asia/Shanghai — use alignToDayEnd`,
          );
        }
      }
      return formApi.getFormStatistic({
        repeated_id: args.repeated_id,
        req_type: args.req_type,
        ...(args.start_time !== undefined && { start_time: args.start_time }),
        ...(args.end_time !== undefined && { end_time: args.end_time }),
        ...(args.limit !== undefined && { limit: args.limit }),
        ...(args.cursor !== undefined && { cursor: args.cursor }),
      });
    }),
  );

  server.registerTool(
    "doc_get_form_info",
    {
      description:
        "Get a WeCom collection form's full configuration: title/desc/header, questions, settings, and any repetition-cycle IDs (repeated_id[]). Read-side adds: formid, repeated_id (cycle IDs from timed_repeat_info; non-empty when repetition enabled — feed into doc_get_form_answer), and rule_ctime/rule_mtime inside timed_repeat_info. Note read/write asymmetry on fill_out_auth: get returns {0,1,4} but doc_modify_form oper=2 only accepts {0,1}. Response form_info passthrough at MCP layer. Write-through: the form is cached locally under wecom-doc://forms/{formid} for cross-session discovery.",
      inputSchema: {
        formid: z.string().min(1).describe("Form ID (from doc_create_form)"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler(async (args) => {
      const res = await formApi.getFormInfo({ formid: args.formid });
      // Response.form_info is a passthrough Record; extract title if present.
      const formInfo = (res as { form_info?: Record<string, unknown> }).form_info;
      const title = extractFormTitle(formInfo);
      await safeCacheWrite("recordFetch", args.formid, () =>
        formCache.recordFetch({
          formid: args.formid,
          ...(title !== undefined && { form_title: title }),
          snapshot: res,
        }),
      );
      return res;
    }),
  );

  server.registerTool(
    "doc_get_form_answer",
    {
      description:
        "Fetch full answer details for WeCom form submissions. PREFLIGHT CHAIN: call doc_get_form_info to get question_id+reply_type per question, then doc_get_form_statistic (req_type=2) to collect answer_id list, then this tool. answer_ids are NOT derivable from form_info alone. Per-call WeCom cap is 100 (BATCH_LIMITS.getFormAnswer); this handler auto-chunks larger inputs and concatenates answer_list[] across sequential calls (order preserved). A mid-chunk failure aborts — partial results NOT returned. Response FormAnswer: identity fields (userid/tmp_external_userid/user_name) ALL absent for anonymous submissions; answer_status=3 marks removed/deleted entries (callers should skip or flag these). reply.items[] populates exactly ONE *_reply field per question based on its reply_type (text/option/file/department/member/duration variants) — passthrough at MCP layer for forward-compat with unknown reply_type.",
      inputSchema: {
        repeated_id: z
          .string()
          .min(1)
          .describe("Cycle ID (from doc_get_form_info.repeated_id)"),
        answer_ids: z
          .array(z.number().int())
          .min(1)
          .describe(
            "Answer IDs from doc_get_form_statistic (req_type=2) FormSubmitUser.answer_id. Handler auto-chunks at 100 per API call; no MCP-side cap",
          ),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler(async (args) => {
      const chunks = chunkBatch(args.answer_ids, BATCH_LIMITS.getFormAnswer);
      const merged: FormAnswer[] = [];
      let last: DocGetFormAnswerResponse | undefined;
      for (const chunk of chunks) {
        const res = await formApi.getFormAnswer({
          repeated_id: args.repeated_id,
          answer_ids: chunk,
        });
        merged.push(...res.answer.answer_list);
        last = res;
      }
      // Preserve last response envelope (errcode/errmsg) but with merged list.
      // chunks is guaranteed non-empty because answer_ids is zod-enforced min(1),
      // so `last` is always assigned.
      return {
        ...(last as DocGetFormAnswerResponse),
        answer: { answer_list: merged },
      };
    }),
  );

  server.registerTool(
    "doc_evict_form_cache",
    {
      description:
        "Remove a single form entry from the LOCAL MCP cache (wecom-doc://forms resource). Use after the user has manually deleted the form via the WeCom admin UI — WeCom does NOT expose a delete_form API, so this is the only way to keep the cache in sync. LOCAL-ONLY: does NOT touch the WeCom server. Returns {existed: true} if a cached entry was removed, {existed: false} otherwise (idempotent — calling twice is safe).",
      inputSchema: {
        formid: z
          .string()
          .min(1)
          .describe("Form ID to remove from the local cache."),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler(async (args) => {
      const existed = await formCache.evict(args.formid);
      return { existed };
    }),
  );
}
