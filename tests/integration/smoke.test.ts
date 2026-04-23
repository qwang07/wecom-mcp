import { describe, expect, test } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createTokenManager } from "../../src/auth/token-manager";
import { registerApproval } from "../../src/modules/approval/register";
import { registerContact } from "../../src/modules/contact/register";
import { registerDoc } from "../../src/modules/doc/register";
import { registerDrive } from "../../src/modules/drive/register";

/**
 * Phase F smoke test — instantiates MCP server, calls all 4 register entry
 * points, and asserts the full 75-tool public surface is reachable.
 *
 * NO live WeCom calls: token manager is lazy (fetches only on first use),
 * so registration is side-effect-free and works without real credentials.
 * Doc lifecycle integration tests (T-E.47) are a separate manual-with-creds
 * suite.
 */

// Canonical tool list — must match grep over src/modules/*/tools/*.ts exactly.
// Grouped by module, verb-first names (T-E.50 canonical).
const EXPECTED_TOOLS = {
  contact: ["contact_get_user", "contact_list_departments", "contact_list_users"],
  approval: [
    "approval_apply_event",
    "approval_create_template",
    "approval_evict_template_cache",
    "approval_get_detail",
    "approval_get_template",
    "approval_list_instances",
    "approval_update_template",
  ],
  drive: [
    "drive_add_file_acl",
    "drive_add_space_acl",
    "drive_create_file",
    "drive_create_space",
    "drive_delete_file",
    "drive_delete_file_acl",
    "drive_delete_space_acl",
    "drive_dismiss_space",
    "drive_download_file",
    "drive_evict_space_cache",
    "drive_get_file_info",
    "drive_get_file_permission",
    "drive_get_space_info",
    "drive_list_files",
    "drive_move_file",
    "drive_rename_file",
    "drive_rename_space",
    "drive_share_file",
    "drive_share_space",
    "drive_update_file_setting",
    "drive_update_space_setting",
    "drive_upload_file",
  ],
  doc: [
    // management (6)
    "doc_create",
    "doc_delete",
    "doc_evict_document_cache",
    "doc_get_info",
    "doc_rename",
    "doc_share",
    // content (5)
    "doc_edit_content",
    "doc_edit_sheet",
    "doc_get_content",
    "doc_get_sheet_properties",
    "doc_get_sheet_range_data",
    // smartsheet (25)
    "doc_smartsheet_add_field_group",
    "doc_smartsheet_add_fields",
    "doc_smartsheet_add_records",
    "doc_smartsheet_add_sheet",
    "doc_smartsheet_add_view",
    "doc_smartsheet_create_content_priv_rule",
    "doc_smartsheet_delete_content_priv_rule",
    "doc_smartsheet_delete_field_groups",
    "doc_smartsheet_delete_fields",
    "doc_smartsheet_delete_records",
    "doc_smartsheet_delete_sheet",
    "doc_smartsheet_delete_views",
    "doc_smartsheet_get_content_priv",
    "doc_smartsheet_get_field_groups",
    "doc_smartsheet_get_fields",
    "doc_smartsheet_get_records",
    "doc_smartsheet_get_sheet",
    "doc_smartsheet_get_views",
    "doc_smartsheet_update_content_priv",
    "doc_smartsheet_update_content_priv_rule_members",
    "doc_smartsheet_update_field_group",
    "doc_smartsheet_update_fields",
    "doc_smartsheet_update_records",
    "doc_smartsheet_update_sheet",
    "doc_smartsheet_update_view",
    // form (6)
    "doc_create_form",
    "doc_evict_form_cache",
    "doc_get_form_answer",
    "doc_get_form_info",
    "doc_get_form_statistic",
    "doc_modify_form",
    // permission (4)
    "doc_get_permission",
    "doc_set_join_rule",
    "doc_set_member",
    "doc_set_security",
    // image (1)
    "doc_upload_image",
  ],
} as const;

const EXPECTED_COUNT = {
  contact: 3,
  approval: 7,
  drive: 22,
  doc: 47,
  total: 79,
} as const;

function buildServer(): McpServer {
  const tm = createTokenManager({
    corpId: process.env.WECOM_CORP_ID ?? "stub-corp-id",
    corpSecret: process.env.WECOM_CORP_SECRET ?? "stub-corp-secret",
    adminUserid: process.env.WECOM_ADMIN_USERID ?? "stub-admin",
  });
  const server = new McpServer({ name: "wecom-mcp-smoke", version: "0.0.0" });
  registerContact(server, tm);
  const corpId = process.env.WECOM_CORP_ID ?? "stub-corp-id";
  const cacheDir = `${process.env.TMPDIR ?? "/tmp"}/wecom-smoke-cache`;
  registerApproval(server, tm, corpId, { cacheDir });
  registerDoc(server, tm, corpId, { cacheDir });
  registerDrive(server, tm, corpId, process.env.WECOM_ADMIN_USERID, { cacheDir });
  return server;
}

function listTools(server: McpServer): string[] {
  const tools = (server as unknown as { _registeredTools: Record<string, unknown> })
    ._registeredTools;
  return Object.keys(tools).sort();
}

function listResources(server: McpServer): string[] {
  // Static resources keyed by URI; ResourceTemplates keyed by name.
  const r = server as unknown as {
    _registeredResources?: Record<string, unknown>;
    _registeredResourceTemplates?: Record<string, unknown>;
  };
  const staticKeys = Object.keys(r._registeredResources ?? {});
  const templateKeys = Object.keys(r._registeredResourceTemplates ?? {});
  return [...staticKeys, ...templateKeys].sort();
}

describe("Phase F smoke — full tool surface", () => {
  test(`total tool count = ${EXPECTED_COUNT.total}`, () => {
    const names = listTools(buildServer());
    expect(names).toHaveLength(EXPECTED_COUNT.total);
  });

  test("per-module tool counts match spec §1 (3/7/22/47)", () => {
    const names = new Set(listTools(buildServer()));
    expect(EXPECTED_TOOLS.contact).toHaveLength(EXPECTED_COUNT.contact);
    expect(EXPECTED_TOOLS.approval).toHaveLength(EXPECTED_COUNT.approval);
    expect(EXPECTED_TOOLS.drive).toHaveLength(EXPECTED_COUNT.drive);
    expect(EXPECTED_TOOLS.doc).toHaveLength(EXPECTED_COUNT.doc);
    // Each expected tool must be registered
    for (const name of [
      ...EXPECTED_TOOLS.contact,
      ...EXPECTED_TOOLS.approval,
      ...EXPECTED_TOOLS.drive,
      ...EXPECTED_TOOLS.doc,
    ]) {
      expect(names.has(name)).toBe(true);
    }
  });

  test("no unexpected (extra) tools registered", () => {
    const registered = new Set(listTools(buildServer()));
    const expected = new Set<string>([
      ...EXPECTED_TOOLS.contact,
      ...EXPECTED_TOOLS.approval,
      ...EXPECTED_TOOLS.drive,
      ...EXPECTED_TOOLS.doc,
    ]);
    const extras = [...registered].filter((n) => !expected.has(n));
    expect(extras).toEqual([]);
  });

  test("all registered names follow verb-first shape (T-E.50 rule)", () => {
    const names = listTools(buildServer());
    // Canonical verbs that must appear right after the module prefix (or
    // sub-module prefix for doc_smartsheet_*). Bare `doc_<verb>` tools like
    // doc_create/doc_rename/doc_delete/doc_share are two-segment and use the
    // verb directly as the second segment — same rule, zero target noun.
    const VERBS = new Set([
      "create",
      "rename",
      "delete",
      "share",
      "get",
      "list",
      "update",
      "add",
      "set",
      "dismiss",
      "move",
      "upload",
      "download",
      "modify",
      "apply",
      "edit",
      "evict",
    ]);
    for (const name of names) {
      const parts = name.split("_");
      // parts[0] is module prefix
      // For doc_smartsheet_*, parts[1] is sub-module — verb is at parts[2].
      const verbIdx = parts[0] === "doc" && parts[1] === "smartsheet" ? 2 : 1;
      const verb = parts[verbIdx] ?? "";
      expect(VERBS.has(verb)).toBe(true);
    }
  });
});

describe("Phase F smoke — MCP Resources surface", () => {
  test("approval module registers 2 resources (T-D.9)", () => {
    const resources = listResources(buildServer());
    // List resource keyed by URI, template resource keyed by name.
    expect(resources).toContain("wecom-approval://templates");
    expect(resources).toContain("approval-template-detail");
  });

  test("drive module registers 4 resources (3 templated + 1 list)", () => {
    const resources = listResources(buildServer());
    expect(resources).toContain("space-info");
    expect(resources).toContain("file-list");
    expect(resources).toContain("file-info");
    expect(resources).toContain("wecom-drive://spaces");
  });

  test("doc module registers wecom-doc://forms + wecom-doc://documents (T-H.2/H.3)", () => {
    const resources = listResources(buildServer());
    expect(resources).toContain("wecom-doc://forms");
    expect(resources).toContain("wecom-doc://documents");
  });
});
