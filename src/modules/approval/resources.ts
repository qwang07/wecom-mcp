import {
  ResourceTemplate,
  type McpServer,
} from "@modelcontextprotocol/sdk/server/mcp.js";
import type { TemplateCache } from "./cache";

/**
 * Approval MCP Resources (T-D.9). Exposes the local template registry as
 * addressable MCP resources so LLMs can enumerate / inspect templates
 * across sessions.
 *
 *   wecom-approval://templates              → list all cached templates
 *   wecom-approval://templates/{template_id} → single template details
 *
 * Both resources emit JSON (MIME: application/json). The detail resource
 * throws when template_id is not in the cache — MCP will surface as an
 * error to the client.
 */
export function registerApprovalResources(
  server: McpServer,
  cache: TemplateCache,
): void {
  // LIST: full cached roster
  server.registerResource(
    "approval-templates-list",
    "wecom-approval://templates",
    {
      description:
        "List of approval templates known to this MCP server. Populated by write-through from approval_create_template / approval_update_template / approval_get_template. Each entry: {template_id, name?, name_from_api?, created_at?, last_fetched_at?}. WeCom has no list_templates API — this list reflects only templates the MCP has observed. Use approval_get_template(template_id) to fetch the full definition on demand.",
      mimeType: "application/json",
    },
    async (uri) => {
      const entries = await cache.list();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(entries, null, 2),
          },
        ],
      };
    },
  );

  // DETAIL: single template metadata + optional cached definition
  server.registerResource(
    "approval-template-detail",
    new ResourceTemplate("wecom-approval://templates/{template_id}", {
      list: undefined,
    }),
    {
      description:
        "Cached metadata + full definition (if ever fetched) for one approval template. Call approval_get_template to refresh/populate the definition field.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const template_id = String(variables.template_id);
      const entry = await cache.get(template_id);
      if (!entry) {
        throw new Error(
          `No cached metadata for template_id='${template_id}'. The MCP has not observed this template via create/update/get. If you know it exists, call approval_get_template(template_id) to fetch and cache it.`,
        );
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(entry, null, 2),
          },
        ],
      };
    },
  );
}
