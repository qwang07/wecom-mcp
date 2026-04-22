import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import type { FormApi } from "../api/form";

export function registerFormTools(server: McpServer, formApi: FormApi): void {
  server.registerTool(
    "doc_create_form",
    {
      description:
        "Create a new WeCom collection form. Returns formid (DISTINCT from docid — see ID taxonomy in doc_rename note; doc_get_info / doc_edit_content do NOT accept formid; forms have dedicated get/stat/answer endpoints). form_info shape (passthrough at MCP layer; WeCom validates server-side): form_title required; form_question.items[] up to 200; FormReplyType per question (1/2/3/5/9/10/11/14/15/16/17/18/19/22 — 14 values with gaps); for select/multi/dropdown (reply_type 2/3/15) option_item required; for image/file caps count<=9 size<=3000MB; FormSetting: when timed_repeat_info.enable=true fill_in_range REQUIRED; timed_finish vs timed_repeat_info mutually exclusive (repeat wins). Location pairing: omit both spaceid/fatherid for default location; if one provided the other must be too.",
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
      return formApi.createForm({
        ...(args.spaceid !== undefined && { spaceid: args.spaceid }),
        ...(args.fatherid !== undefined && { fatherid: args.fatherid }),
        form_info: args.form_info,
      });
    }),
  );

  server.registerTool(
    "doc_modify_form",
    {
      description:
        "Modify a WeCom collection form. Discriminated by oper: oper=1 replaces ALL questions (form_question.items[]) and patches form_title/form_desc/form_header (omitted = unchanged); oper=2 replaces form_setting. Don't mix questions and settings — use two separate calls. Mark deleted questions/options with status:2 (do NOT omit). Read/write asymmetry on fill_out_auth: create accepts {0,1,4} but oper=2 modify accepts only {0,1} (cannot set 4 family-school); forms created with fill_out_auth=4 cannot have it modified at all (server-enforced). form_info passthrough at MCP layer; WeCom validates discriminated shape per spec §4.4 lines 5487-5500. No annotation (write).",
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
    wrapToolHandler((args) =>
      formApi.modifyForm({
        oper: args.oper,
        formid: args.formid,
        ...(args.form_info !== undefined && { form_info: args.form_info }),
      }),
    ),
  );
}
