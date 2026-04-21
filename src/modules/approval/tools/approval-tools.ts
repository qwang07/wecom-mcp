import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import {
  ApplyDataFieldSchema,
  ApprovalFilterSchema,
  MAX_LIST_TIME_SPAN_SECONDS,
  ProcessConfigSchema,
  SummaryListFieldSchema,
  UnixSecondsStringSchema,
} from "../../../schemas/approval";
import type { ApprovalApi } from "../api/approval";

export function registerApprovalTools(server: McpServer, approvalApi: ApprovalApi): void {
  server.registerTool(
    "approval_apply_event",
    {
      description:
        "Submit a new WeCom approval request on behalf of a user. Call approval_get_template FIRST to learn the template's control IDs, option keys, and vacation_list IDs before constructing apply_data.contents. Constraints: apply_data.contents MUST NOT include Tips/Formula/PunchCorrection (server-computed/read-only); summary_list 1-3 rows with each text <=20 chars; process is REQUIRED when use_template_approver=0; Attendance/Vacation halfday date_range.new_begin/new_end must be aligned to 00:00 or 12:00 Asia/Shanghai.",
      inputSchema: {
        creator_userid: z
          .string()
          .min(1)
          .describe("Submitter userid (must be within the app's visible scope)"),
        template_id: z.string().min(1).describe("Template to apply against"),
        use_template_approver: z
          .union([z.literal(0), z.literal(1)])
          .describe("0=specify approver via `process`, 1=use admin-configured flow"),
        choose_department: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe("Submitter's department ID; defaults to main_department"),
        process: ProcessConfigSchema.optional().describe(
          "Required when use_template_approver=0. Defines approver/cc/handler node flow.",
        ),
        apply_data: ApplyDataFieldSchema.describe(
          "Form contents. Excludes Tips/Formula/PunchCorrection controls.",
        ),
        summary_list: SummaryListFieldSchema.describe(
          "1-3 summary rows displayed on the approval card; each text <=20 chars",
        ),
      },
    },
    wrapToolHandler(async (args) => {
      if (args.use_template_approver === 0 && !args.process) {
        throw new Error(
          "process is required when use_template_approver=0 (specify approver node_list)",
        );
      }
      return approvalApi.applyEvent({
        creator_userid: args.creator_userid,
        template_id: args.template_id,
        use_template_approver: args.use_template_approver,
        ...(args.choose_department !== undefined && { choose_department: args.choose_department }),
        ...(args.process !== undefined && { process: args.process }),
        apply_data: args.apply_data,
        summary_list: args.summary_list,
      });
    }),
  );

  server.registerTool(
    "approval_get_detail",
    {
      description:
        "Get the complete state of a WeCom approval instance by sp_no — applicant (applyer OR batch_applyer, mutually exclusive), sp_status, sp_record[] (legacy per-node history), process_list.node_list[] (new-style workflow tracking with handlers), apply_data.contents (filled form values covering all 18 ControlInstance variants including read-only PunchCorrection/Formula), notifyer, comments. Response is passed through raw so unknown control types and future server-added fields flow through.",
      inputSchema: {
        sp_no: z.string().min(1).describe("Approval instance number (from approval_apply_event)"),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler((args) => approvalApi.getApprovalDetail({ sp_no: args.sp_no })),
  );

  server.registerTool(
    "approval_list_instances",
    {
      description:
        "Batch-query WeCom approval instance numbers (sp_no) within a submit-time window. Returns up to 100 per page; paginate with new_next_cursor (first call: new_cursor=\"\"; pagination is exhausted when response omits new_next_cursor). Time span MUST be <= 31 days. Supported filter keys: template_id / creator / department / sp_status / record_type — keys AND-combined; repeated `department` keys OR-combined. Self-built apps only return instances from users within the app's visible scope. Follow up with approval_get_detail per sp_no for full record.",
      inputSchema: {
        starttime: UnixSecondsStringSchema.describe(
          "Submit-time lower bound — Unix seconds as string",
        ),
        endtime: UnixSecondsStringSchema.describe(
          "Submit-time upper bound — Unix seconds as string. endtime - starttime must be <= 31 days.",
        ),
        new_cursor: z.string().describe('Pagination cursor. First call: "". Use prior new_next_cursor otherwise.'),
        size: z.number().int().min(1).max(100).describe("Page size (1..100)"),
        filters: z
          .array(ApprovalFilterSchema)
          .optional()
          .describe(
            "Optional filters. Multi-department OR; other keys single-value AND.",
          ),
      },
      annotations: { readOnlyHint: true },
    },
    wrapToolHandler(async (args) => {
      const start = Number(args.starttime);
      const end = Number(args.endtime);
      if (end <= start) {
        throw new Error("endtime must be strictly greater than starttime");
      }
      if (end - start > MAX_LIST_TIME_SPAN_SECONDS) {
        throw new Error(
          `time span must be <= 31 days (${MAX_LIST_TIME_SPAN_SECONDS} seconds); got ${end - start}`,
        );
      }
      return approvalApi.getApprovalInfo({
        starttime: args.starttime,
        endtime: args.endtime,
        new_cursor: args.new_cursor,
        size: args.size,
        ...(args.filters !== undefined && { filters: args.filters }),
      });
    }),
  );
}
