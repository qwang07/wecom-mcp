/**
 * Doc module local caches (T-H.2 forms, T-H.3 documents).
 *
 * Both facades sit on top of the shared src/util/resource-cache.ts.
 * Neither WeCom `get_form_list` nor `list_docs` exists, so without this
 * file LLMs can't rediscover forms/documents they created earlier.
 *
 * Files under ~/.wecom-mcp/<corp_id>/:
 *   doc-forms.json        keyed by formid
 *   doc-documents.json    keyed by docid     (T-H.3)
 */
import {
  createResourceCache,
  type ResourceCache,
} from "../../util/resource-cache";

// ============================================================================
// Form cache (T-H.2)
// ============================================================================

export interface FormCacheEntry {
  formid: string;
  /** Title from request payload or fetched info. */
  form_title?: string;
  /** Unix ms — first observed via recordCreate. */
  created_at?: number;
  /** Unix ms — set/refreshed by recordFetch. */
  last_fetched_at?: number;
  /** Full `doc_get_form_info` response body (populated only on fetch). */
  snapshot?: unknown;
}

export interface FormCache {
  list(): Promise<FormCacheEntry[]>;
  get(formid: string): Promise<FormCacheEntry | undefined>;
  recordCreate(params: { formid: string; form_title: string }): Promise<void>;
  recordUpdate(params: { formid: string; form_title: string }): Promise<void>;
  recordFetch(params: {
    formid: string;
    form_title?: string;
    snapshot: unknown;
  }): Promise<void>;
  /**
   * Remove from cache. WeCom has no delete_form API — forms can only be
   * removed via the admin UI. This is LOCAL-ONLY cleanup.
   */
  evict(formid: string): Promise<boolean>;
}

export interface CacheOptions {
  corpId: string;
  cacheDir: string;
}

export function createFormCache(opts: CacheOptions): FormCache {
  const cache: ResourceCache<FormCacheEntry> = createResourceCache({
    corpId: opts.corpId,
    cacheDir: opts.cacheDir,
    filename: "doc-forms.json",
  });
  return {
    list: () => cache.list(),
    get: (formid) => cache.get(formid),
    async recordCreate({ formid, form_title }) {
      await cache.upsert(formid, (existing) => ({
        ...existing,
        formid,
        form_title,
        created_at: existing?.created_at ?? Date.now(),
      }));
    },
    async recordUpdate({ formid, form_title }) {
      await cache.upsert(formid, (existing) => ({
        ...existing,
        formid,
        form_title,
      }));
    },
    async recordFetch({ formid, form_title, snapshot }) {
      await cache.upsert(formid, (existing) => ({
        ...existing,
        formid,
        ...(form_title !== undefined && { form_title }),
        snapshot,
        last_fetched_at: Date.now(),
      }));
    },
    evict: (formid) => cache.evict(formid),
  };
}
