import { describe, expect, test } from "bun:test";
import { registerTemplateTools } from "../../../../src/modules/approval/tools/template-tools";
import type { TemplateApi } from "../../../../src/modules/approval/api/template";
import { assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubTemplateApi,
  stubTemplateCache,
  type ToolView,
} from "../../support/approval-test-helpers";

/**
 * Tests for approval_evict_template_cache (T-D.12).
 *
 * Tool is purely local — does NOT call WeCom. Tests verify the cache
 * primitive integration + return shape + zod input bounds + annotation.
 */

function registerAndGet(api: TemplateApi, cache = stubTemplateCache()): ToolView {
  const server = makeServer();
  registerTemplateTools(server, api, cache);
  return getRegisteredTool(server, "approval_evict_template_cache");
}

const noopApi = stubTemplateApi({});

describe("approval_evict_template_cache — U1 success", () => {
  test("returns {existed: true} when template_id is in cache", async () => {
    const cache = stubTemplateCache({
      tpl_x: { template_id: "tpl_x", name: "X" },
    });
    const { call } = registerAndGet(noopApi, cache);
    const res = await call({ template_id: "tpl_x" });
    assertMcpSuccess(res, (data: { existed: boolean }) => {
      expect(data.existed).toBe(true);
    });
    // Side effect: entry removed from cache
    expect(await cache.get("tpl_x")).toBeUndefined();
    // Eviction recorded in callLog
    const evictCall = cache.callLog.find((c) => c.method === "evict");
    expect(evictCall).toEqual({ method: "evict", template_id: "tpl_x", existed: true });
  });

  test("returns {existed: false} when template_id is unknown (idempotent)", async () => {
    const cache = stubTemplateCache();
    const { call } = registerAndGet(noopApi, cache);
    const res = await call({ template_id: "never_existed" });
    assertMcpSuccess(res, (data: { existed: boolean }) => {
      expect(data.existed).toBe(false);
    });
  });

  test("does NOT call any WeCom API (local-only)", async () => {
    let apiCalls = 0;
    const api = stubTemplateApi({
      createTemplate: async () => {
        apiCalls++;
        throw new Error("should not be reached");
      },
      updateTemplate: async () => {
        apiCalls++;
        throw new Error("should not be reached");
      },
      getTemplateDetail: async () => {
        apiCalls++;
        throw new Error("should not be reached");
      },
    });
    const cache = stubTemplateCache({
      tpl_x: { template_id: "tpl_x" },
    });
    const { call } = registerAndGet(api, cache);
    await call({ template_id: "tpl_x" });
    expect(apiCalls).toBe(0);
  });
});

describe("approval_evict_template_cache — annotations", () => {
  test("registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(noopApi);
    expect(annotations?.destructiveHint).toBe(true);
  });

  test("NOT registered with readOnlyHint", () => {
    const { annotations } = registerAndGet(noopApi);
    expect(annotations?.readOnlyHint).toBeUndefined();
  });
});

describe("approval_evict_template_cache — U2/U3 zod input validation", () => {
  test("U2: missing template_id rejected", () => {
    const { inputSchema } = registerAndGet(noopApi);
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: empty template_id rejected", () => {
    const { inputSchema } = registerAndGet(noopApi);
    expect(inputSchema.safeParse({ template_id: "" }).success).toBe(false);
  });

  test("U3: non-string template_id rejected", () => {
    const { inputSchema } = registerAndGet(noopApi);
    expect(inputSchema.safeParse({ template_id: 123 }).success).toBe(false);
  });
});
