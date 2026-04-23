/**
 * Doc module local caches (T-H.2 forms, T-H.3 documents).
 *
 * Both facades sit on top of the shared src/util/resource-cache.ts.
 * Neither WeCom `get_form_list` nor `list_docs` exists, so without this
 * file LLMs can't rediscover forms/documents they created earlier.
 *
 * Files under ~/.wecom-mcp/<corp_id>/:
 *   doc-forms.json        keyed by formid
 *   doc-documents.json    keyed by docid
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
   * Remove from cache. `doc_delete(formid)` auto-evicts on success.
   * This method also exposed manually via `doc_evict_form_cache` tool for
   * cache-sync scenarios (e.g. form deleted through admin UI).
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

// ============================================================================
// Document cache (T-H.3)
// ============================================================================

/**
 * DocType values per spec §4.4: 3=文档, 4=表格, 10=智能表格.
 */
export type DocType = 3 | 4 | 10;

export interface DocumentCacheEntry {
  docid: string;
  /** Document name from create payload, rename payload, or fetched info. */
  doc_name?: string;
  /** 3=doc, 4=spreadsheet, 10=smartsheet. Set on recordCreate; preserved
   *  afterward (doesn't change for an existing doc). */
  doc_type?: DocType;
  /** Unix ms — first observed via recordCreate. */
  created_at?: number;
  /** Unix ms — set/refreshed by recordFetch. */
  last_fetched_at?: number;
  /** Full `doc_get_info` response body (populated only on fetch). */
  snapshot?: unknown;
}

export interface DocumentCache {
  list(): Promise<DocumentCacheEntry[]>;
  get(docid: string): Promise<DocumentCacheEntry | undefined>;
  recordCreate(params: {
    docid: string;
    doc_name: string;
    doc_type: DocType;
  }): Promise<void>;
  recordUpdate(params: { docid: string; doc_name: string }): Promise<void>;
  recordFetch(params: {
    docid: string;
    doc_name?: string;
    doc_type?: DocType;
    snapshot: unknown;
  }): Promise<void>;
  /**
   * Remove from cache. `doc_delete(docid)` auto-evicts on success (WeCom
   * really deletes server-side). Also exposed manually via
   * `doc_evict_document_cache` tool for cache-sync scenarios.
   */
  evict(docid: string): Promise<boolean>;
}

export function createDocumentCache(opts: CacheOptions): DocumentCache {
  const cache: ResourceCache<DocumentCacheEntry> = createResourceCache({
    corpId: opts.corpId,
    cacheDir: opts.cacheDir,
    filename: "doc-documents.json",
  });
  return {
    list: () => cache.list(),
    get: (docid) => cache.get(docid),
    async recordCreate({ docid, doc_name, doc_type }) {
      await cache.upsert(docid, (existing) => ({
        ...existing,
        docid,
        doc_name,
        doc_type,
        created_at: existing?.created_at ?? Date.now(),
      }));
    },
    async recordUpdate({ docid, doc_name }) {
      await cache.upsert(docid, (existing) => ({
        ...existing,
        docid,
        doc_name,
      }));
    },
    async recordFetch({ docid, doc_name, doc_type, snapshot }) {
      await cache.upsert(docid, (existing) => ({
        ...existing,
        docid,
        ...(doc_name !== undefined && { doc_name }),
        ...(doc_type !== undefined && { doc_type }),
        snapshot,
        last_fetched_at: Date.now(),
      }));
    },
    evict: (docid) => cache.evict(docid),
  };
}
