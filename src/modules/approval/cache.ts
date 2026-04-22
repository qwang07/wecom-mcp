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
 * - Per-corp isolation via directory keyed by corp_id.
 * - Malformed / missing file → treated as empty cache, next write recovers.
 * - Pure factory + DI: caller owns the cache dir choice (prod defaults to
 *   `~/.wecom-mcp/`; tests pass a tmpdir). No env lookup inside.
 * - No in-memory cache — each call reads/writes the file. Scale assumed
 *   small (at most hundreds of templates per corp).
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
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
}

export interface TemplateCacheOptions {
  corpId: string;
  /** Directory that will hold `<corpId>/approval-templates.json`. */
  cacheDir: string;
}

type CacheFile = Record<string, TemplateCacheEntry>;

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
  await writeFile(cachePath(opts), JSON.stringify(data, null, 2), "utf8");
}

export function createTemplateCache(opts: TemplateCacheOptions): TemplateCache {
  return {
    async list() {
      const file = await readCacheFile(opts);
      return Object.values(file);
    },

    async get(template_id) {
      const file = await readCacheFile(opts);
      return file[template_id];
    },

    async recordCreate({ template_id, name }) {
      const file = await readCacheFile(opts);
      const existing = file[template_id];
      file[template_id] = {
        ...existing,
        template_id,
        name,
        created_at: existing?.created_at ?? Date.now(),
      };
      await writeCacheFile(opts, file);
    },

    async recordUpdate({ template_id, name }) {
      const file = await readCacheFile(opts);
      const existing = file[template_id];
      file[template_id] = {
        ...existing,
        template_id,
        name,
      };
      await writeCacheFile(opts, file);
    },

    async recordFetch({ template_id, name_from_api, definition }) {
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
    },
  };
}
