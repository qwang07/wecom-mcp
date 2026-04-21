import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import {
  TemplateContentFieldSchema,
  TemplateNameFieldSchema,
} from "../../../schemas/approval";
import type { TemplateApi } from "../api/template";

export function registerTemplateTools(server: McpServer, templateApi: TemplateApi): void {
  server.registerTool(
    "approval_create_template",
    {
      description:
        "Create a new WeCom approval template. Template becomes active immediately with default workflow configuration. All control types (Text/Number/Selector/Contact/File/Table/Vacation/Attendance etc.) can be composed. Constraints: template_name text <=40 chars; control title <=40 chars; placeholder <=80 chars; control id format <ControlType>-<suffix>; control id/title unique within template; only ONE Vacation OR Attendance control allowed; Table.children cannot contain Table/Vacation/Attendance. Read-only control types (Formula, PunchCorrection) are rejected.",
      inputSchema: {
        template_name: TemplateNameFieldSchema.describe(
          "Multilingual template name (each text <=40 chars; at least 1 LangText required)",
        ),
        template_content: TemplateContentFieldSchema.describe(
          "Controls list (ordered, non-empty)",
        ),
      },
    },
    wrapToolHandler((args) =>
      templateApi.createTemplate({
        template_name: args.template_name,
        template_content: args.template_content,
      }),
    ),
  );
}
