/**
 * Approval template registry (T-D.9).
 *
 * WeCom has no list_templates endpoint, so the MCP server cannot discover
 * templates created in past sessions. This module persists a small
 * {template_id, name, ...} index at
 *   `<cacheDir>/<corpId>/approval-templates.json`
 * so MCP Resources (`wecom-approval://templates/...`) can enumerate them.
 *
 * Design notes:
 * - Per-corp isolation via directory keyed by corp_id (validated).
 * - Pure factory + DI: caller owns the cache dir choice (prod defaults to
 *   `~/.wecom-mcp/`; tests pass a tmpdir). No env lookup inside.
 * - Atomic write via tmp-file + rename: crash-safe + concurrent-reader safe.
 * - Per-instance serialization of read-modify-write via promise chain so
 *   concurrent tool invocations don't lose updates. (Cross-process mutex
 *   out of scope — only one MCP server per corp is supported at a time.)
 * - Malformed / missing file → treated as empty cache, next write recovers.
 * - No in-memory cache — each call reads/writes the file. Scale assumed
 *   small (at most hundreds of templates per corp).
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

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
   * Idempotent: calling twice returns true then false.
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

type CacheFile = Record<string, TemplateCacheEntry>;

// WeCom corp IDs are alphanumeric with underscores / hyphens. Reject any
// corpId that could escape the cacheDir via path traversal or NUL injection.
const CORP_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

function validateCorpId(corpId: string): void {
  if (!CORP_ID_PATTERN.test(corpId)) {
    throw new Error(
      `Invalid corp_id for template cache: ${JSON.stringify(corpId)}. Must match /^[A-Za-z0-9_-]+$/ — prevents path traversal when joined into the cache directory.`,
    );
  }
}

function cachePath(opts: TemplateCacheOptions): string {
  return join(opts.cacheDir, opts.corpId, "approval-templates.json");
}

async function readCacheFile(opts: TemplateCacheOptions): Promise<CacheFile> {
  try {
    const raw = await readFile(cachePath(opts), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as CacheFile;
    }
    return {};
  } catch {
    // ENOENT or malformed JSON → empty cache. Next write recovers.
    return {};
  }
}

async function writeCacheFile(
  opts: TemplateCacheOptions,
  data: CacheFile,
): Promise<void> {
  const dir = join(opts.cacheDir, opts.corpId);
  await mkdir(dir, { recursive: true });
  const final = cachePath(opts);
  // Atomic replace: write to a unique tmp file then rename over `final`.
  // rename(2) is atomic within a filesystem — concurrent readers see either
  // the old complete file or the new complete file, never a half-written one.
  const tmp = `${final}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await rename(tmp, final);
}

export function createTemplateCache(opts: TemplateCacheOptions): TemplateCache {
  validateCorpId(opts.corpId);

  // Per-instance serialization: every read-modify-write (recordCreate /
  // recordUpdate / recordFetch) chains onto this promise to prevent
  // lost-update races from concurrent tool invocations.
  let writeChain: Promise<unknown> = Promise.resolve();
  function serialize<T>(fn: () => Promise<T>): Promise<T> {
    const next = writeChain.then(fn, fn);
    // Keep the chain alive even if fn rejects — later operations should
    // still run (fresh read from disk recovers any mid-flight loss).
    writeChain = next.catch(() => undefined);
    return next;
  }

  return {
    async list() {
      const file = await readCacheFile(opts);
      return Object.values(file);
    },

    async get(template_id) {
      const file = await readCacheFile(opts);
      return file[template_id];
    },

    recordCreate({ template_id, name }) {
      return serialize(async () => {
        const file = await readCacheFile(opts);
        const existing = file[template_id];
        file[template_id] = {
          ...existing,
          template_id,
          name,
          created_at: existing?.created_at ?? Date.now(),
        };
        await writeCacheFile(opts, file);
      });
    },

    recordUpdate({ template_id, name }) {
      return serialize(async () => {
        const file = await readCacheFile(opts);
        const existing = file[template_id];
        file[template_id] = {
          ...existing,
          template_id,
          name,
        };
        await writeCacheFile(opts, file);
      });
    },

    recordFetch({ template_id, name_from_api, definition }) {
      return serialize(async () => {
        const file = await readCacheFile(opts);
        const existing = file[template_id];
        file[template_id] = {
          ...existing,
          template_id,
          ...(name_from_api !== undefined && { name_from_api }),
          definition,
          last_fetched_at: Date.now(),
        };
        await writeCacheFile(opts, file);
      });
    },

    evict(template_id) {
      return serialize(async () => {
        const file = await readCacheFile(opts);
        if (!(template_id in file)) return false;
        delete file[template_id];
        await writeCacheFile(opts, file);
        return true;
      });
    },
  };
}
