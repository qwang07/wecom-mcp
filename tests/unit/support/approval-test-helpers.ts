import type { ApprovalApi } from "../../../src/modules/approval/api/approval";
import type { TemplateApi } from "../../../src/modules/approval/api/template";
import type { TemplateCache, TemplateCacheEntry } from "../../../src/modules/approval/cache";

const notMocked = async (): Promise<never> => {
  throw new Error("Approval API method not mocked for this test");
};
const unmocked = notMocked as unknown;

export function stubTemplateApi(overrides: Partial<TemplateApi>): TemplateApi {
  return {
    createTemplate: unmocked as TemplateApi["createTemplate"],
    updateTemplate: unmocked as TemplateApi["updateTemplate"],
    getTemplateDetail: unmocked as TemplateApi["getTemplateDetail"],
    ...overrides,
  };
}

export function stubApprovalApi(overrides: Partial<ApprovalApi>): ApprovalApi {
  return {
    applyEvent: unmocked as ApprovalApi["applyEvent"],
    getApprovalDetail: unmocked as ApprovalApi["getApprovalDetail"],
    getApprovalInfo: unmocked as ApprovalApi["getApprovalInfo"],
    ...overrides,
  };
}

/**
 * In-memory TemplateCache stub for unit tests.
 *
 * - No filesystem side-effects (safe to use in any test).
 * - `callLog` on the returned object lets tests assert write-through
 *   invariants (e.g. `approval_create_template` called recordCreate once
 *   with the right template_id/name).
 */
export interface StubTemplateCache extends TemplateCache {
  callLog: Array<
    | { method: "recordCreate"; template_id: string; name: string }
    | { method: "recordUpdate"; template_id: string; name: string }
    | { method: "recordFetch"; template_id: string; name_from_api?: string; definition: unknown }
    | { method: "evict"; template_id: string; existed: boolean }
  >;
}

/**
 * Failing TemplateCache stub — all write paths throw. Used to verify
 * that tool handlers treat cache writes as best-effort (I2).
 */
export function throwingTemplateCache(errMsg = "disk full"): TemplateCache {
  const fail = async (): Promise<void> => {
    throw new Error(errMsg);
  };
  return {
    async list() {
      return [];
    },
    async get() {
      return undefined;
    },
    recordCreate: fail,
    recordUpdate: fail,
    recordFetch: fail,
    async evict() {
      throw new Error(errMsg);
    },
  };
}

export function stubTemplateCache(
  initial: Record<string, TemplateCacheEntry> = {},
): StubTemplateCache {
  const store: Record<string, TemplateCacheEntry> = { ...initial };
  const callLog: StubTemplateCache["callLog"] = [];
  return {
    callLog,
    async list() {
      return Object.values(store);
    },
    async get(template_id) {
      return store[template_id];
    },
    async recordCreate({ template_id, name }) {
      callLog.push({ method: "recordCreate", template_id, name });
      const existing = store[template_id];
      store[template_id] = {
        ...existing,
        template_id,
        name,
        created_at: existing?.created_at ?? Date.now(),
      };
    },
    async recordUpdate({ template_id, name }) {
      callLog.push({ method: "recordUpdate", template_id, name });
      const existing = store[template_id];
      store[template_id] = { ...existing, template_id, name };
    },
    async recordFetch({ template_id, name_from_api, definition }) {
      callLog.push({ method: "recordFetch", template_id, name_from_api, definition });
      const existing = store[template_id];
      store[template_id] = {
        ...existing,
        template_id,
        ...(name_from_api !== undefined && { name_from_api }),
        definition,
        last_fetched_at: Date.now(),
      };
    },
    async evict(template_id) {
      const existed = template_id in store;
      callLog.push({ method: "evict", template_id, existed });
      if (existed) delete store[template_id];
      return existed;
    },
  };
}

export {
  getRegisteredTool,
  makeServer,
  type ToolView,
} from "./drive-test-helpers";
