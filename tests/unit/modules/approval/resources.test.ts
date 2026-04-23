import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createTemplateCache } from "../../../../src/modules/approval/cache";
import { registerApprovalResources } from "../../../../src/modules/approval/resources";

/**
 * Unit tests for the approval MCP Resources (T-D.9).
 *
 * Resources are registered against a fresh McpServer with a cache
 * backed by a tmpdir. Resource URIs:
 *   wecom-approval://templates           — list of cached templates
 *   wecom-approval://templates/{id}      — single template
 */

function newTmpDir(): string {
  return mkdtempSync(join(tmpdir(), "wecom-resources-test-"));
}

interface RegisteredResourceInternals {
  readCallback: (uri: URL, variables: Record<string, unknown>) => Promise<{
    contents: Array<{ uri: string; mimeType?: string; text: string }>;
  }>;
}

function getResource(server: McpServer, key: string): RegisteredResourceInternals {
  // Static resources keyed by URI; ResourceTemplates keyed by name.
  const resources = (
    server as unknown as {
      _registeredResources: Record<string, RegisteredResourceInternals>;
    }
  )._registeredResources;
  const template = (
    server as unknown as {
      _registeredResourceTemplates: Record<string, RegisteredResourceInternals>;
    }
  )._registeredResourceTemplates;
  const r = resources?.[key] ?? template?.[key];
  if (!r) throw new Error(`resource ${key} not registered`);
  return r;
}

describe("registerApprovalResources — wecom-approval://templates (list)", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("empty cache → resource returns [] JSON", async () => {
    const server = new McpServer({ name: "test", version: "0.0.0" });
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    registerApprovalResources(server, cache);
    const res = getResource(server, "wecom-approval://templates");
    const out = await res.readCallback(new URL("wecom-approval://templates"), {});
    expect(out.contents[0]?.mimeType).toBe("application/json");
    const parsed = JSON.parse(out.contents[0]!.text);
    expect(parsed).toEqual([]);
  });

  test("populated cache → resource returns full list", async () => {
    const server = new McpServer({ name: "test", version: "0.0.0" });
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await cache.recordCreate({ template_id: "tpl_1", name: "Leave" });
    await cache.recordCreate({ template_id: "tpl_2", name: "Travel" });
    registerApprovalResources(server, cache);
    const res = getResource(server, "wecom-approval://templates");
    const out = await res.readCallback(new URL("wecom-approval://templates"), {});
    const parsed = JSON.parse(out.contents[0]!.text);
    expect(parsed).toHaveLength(2);
    expect(parsed.map((e: { template_id: string }) => e.template_id).sort()).toEqual([
      "tpl_1",
      "tpl_2",
    ]);
  });
});

describe("registerApprovalResources — wecom-approval://templates/{id}", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("existing id → resource returns single entry", async () => {
    const server = new McpServer({ name: "test", version: "0.0.0" });
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await cache.recordCreate({ template_id: "tpl_1", name: "Leave" });
    registerApprovalResources(server, cache);
    const res = getResource(server, "approval-template-detail");
    const out = await res.readCallback(
      new URL("wecom-approval://templates/tpl_1"),
      { template_id: "tpl_1" },
    );
    const parsed = JSON.parse(out.contents[0]!.text);
    expect(parsed.template_id).toBe("tpl_1");
    expect(parsed.name).toBe("Leave");
  });

  test("missing id → resource throws with identifiable message", async () => {
    const server = new McpServer({ name: "test", version: "0.0.0" });
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    registerApprovalResources(server, cache);
    const res = getResource(server, "approval-template-detail");
    expect(
      res.readCallback(new URL("wecom-approval://templates/unknown"), {
        template_id: "unknown",
      }),
    ).rejects.toThrow(/unknown/);
  });
});
