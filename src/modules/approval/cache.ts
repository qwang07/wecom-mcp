/**
 * Approval template registry (T-D.9; refactored to thin facade in T-H.0).
 *
 * Thin wrapper around src/util/resource-cache.ts — adds typed
 * write-through methods (recordCreate / recordUpdate / recordFetch)
 * with approval-specific field semantics. Shared invariants
 * (traversal guard, atomic rename, writeChain, malformed tolerance)
 * live in the generic factory.
 */
import {
  createResourceCache,
  type ResourceCache,
} from "../../util/resource-cache";

export interface TemplateCacheEntry {
  template_id: string;
  /**
   * Name captured when the template was created or updated (from the request
   * payload — first LangText). May differ from the server-side name if
   * modified via the WeCom admin UI after creation.
   */
  name?: string;
  /**
   * Name from the most recent `approval_get_template` response. When
   * present, this is the authoritative name (server-side canonical).
   */
  name_from_api?: string;
  /** Unix ms — set when entry was first seen via recordCreate. */
  created_at?: number;
  /** Unix ms — set/refreshed by recordFetch / recordUpdate. */
  last_fetched_at?: number;
  /** Full `approval_get_template` response body. Populated only when
   * recordFetch has been called for this template. */
  definition?: unknown;
}

export interface TemplateCache {
  list(): Promise<TemplateCacheEntry[]>;
  get(template_id: string): Promise<TemplateCacheEntry | undefined>;
  recordCreate(params: { template_id: string; name: string }): Promise<void>;
  recordUpdate(params: { template_id: string; name: string }): Promise<void>;
  recordFetch(params: {
    template_id: string;
    name_from_api?: string;
    definition: unknown;
  }): Promise<void>;
  /**
   * Remove an entry from the cache. Returns true iff an entry existed.
   * Idempotent.
   *
   * NOTE: this only affects the local cache file. WeCom has no
   * delete_template API — the corresponding template still exists
   * server-side until removed via the WeCom admin UI.
   */
  evict(template_id: string): Promise<boolean>;
}

export interface TemplateCacheOptions {
  corpId: string;
  /** Directory that will hold `<corpId>/approval-templates.json`. */
  cacheDir: string;
}

export function createTemplateCache(opts: TemplateCacheOptions): TemplateCache {
  const cache: ResourceCache<TemplateCacheEntry> = createResourceCache({
    corpId: opts.corpId,
    cacheDir: opts.cacheDir,
    filename: "approval-templates.json",
  });

  return {
    list: () => cache.list(),
    get: (template_id) => cache.get(template_id),

    async recordCreate({ template_id, name }) {
      await cache.upsert(template_id, (existing) => ({
        ...existing,
        template_id,
        name,
        created_at: existing?.created_at ?? Date.now(),
      }));
    },

    async recordUpdate({ template_id, name }) {
      await cache.upsert(template_id, (existing) => ({
        ...existing,
        template_id,
        name,
      }));
    },

    async recordFetch({ template_id, name_from_api, definition }) {
      await cache.upsert(template_id, (existing) => ({
        ...existing,
        template_id,
        ...(name_from_api !== undefined && { name_from_api }),
        definition,
        last_fetched_at: Date.now(),
      }));
    },

    evict: (template_id) => cache.evict(template_id),
  };
}
