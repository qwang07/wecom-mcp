/**
 * Generic per-corp resource cache (T-H.0).
 *
 * Backs all "Near-zero state" caches documented in spec §1 + §2.9:
 *   - approval-templates.json (approval module)
 *   - drive-spaces.json       (drive module, T-H.1)
 *   - doc-documents.json      (doc module, T-H.3)
 *   - doc-forms.json          (doc module, T-H.2)
 *
 * Invariants enforced here once, not duplicated per module:
 *   - corpId validated against /^[A-Za-z0-9_-]+$/ (path-traversal guard)
 *   - atomic write: JSON.stringify → tmp file → rename(2)
 *   - per-instance writeChain serializes upsert + evict (FIFO) to prevent
 *     lost updates from concurrent tool invocations
 *   - ENOENT / malformed / wrong-shape file → empty cache; next write recovers
 *
 * Scope assumption: at most a few hundred entries per (corp, filename).
 * No in-memory cache; each call reads/writes the file.
 *
 * Module wrappers (TemplateCache / SpaceCache / DocumentCache / FormCache)
 * provide typed write-through semantics (recordCreate / recordUpdate /
 * recordFetch) over this primitive. The generic factory does NOT know
 * about field names — it treats entries as opaque.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface ResourceCache<E> {
  /** All entries (values). */
  list(): Promise<E[]>;
  /** Single entry by key; undefined if not cached. */
  get(id: string): Promise<E | undefined>;
  /**
   * Read-modify-write under the per-instance writeChain.
   * Updater receives the existing entry (or undefined) and returns the new
   * entry to persist. Returns the newly-persisted entry.
   */
  upsert(id: string, updater: (existing: E | undefined) => E): Promise<E>;
  /**
   * Remove an entry by key. Returns true iff the entry existed.
   * Idempotent: calling twice returns true then false.
   */
  evict(id: string): Promise<boolean>;
}

export interface ResourceCacheOptions {
  /** Corp ID — must match /^[A-Za-z0-9_-]+$/ (no path traversal). */
  corpId: string;
  /** Directory that will hold `<corpId>/<filename>`. */
  cacheDir: string;
  /** Per-type filename, e.g. "approval-templates.json". */
  filename: string;
}

type CacheFile<E> = Record<string, E>;

const CORP_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

function validateCorpId(corpId: string): void {
  if (!CORP_ID_PATTERN.test(corpId)) {
    throw new Error(
      `Invalid corp_id for resource cache: ${JSON.stringify(corpId)}. Must match /^[A-Za-z0-9_-]+$/ — prevents path traversal when joined into the cache directory.`,
    );
  }
}

function cachePath(opts: ResourceCacheOptions): string {
  return join(opts.cacheDir, opts.corpId, opts.filename);
}

async function readCacheFile<E>(opts: ResourceCacheOptions): Promise<CacheFile<E>> {
  try {
    const raw = await readFile(cachePath(opts), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as CacheFile<E>;
    }
    return {};
  } catch {
    // ENOENT or malformed JSON → empty cache. Next write recovers.
    return {};
  }
}

async function writeCacheFile<E>(
  opts: ResourceCacheOptions,
  data: CacheFile<E>,
): Promise<void> {
  const dir = join(opts.cacheDir, opts.corpId);
  await mkdir(dir, { recursive: true });
  const final = cachePath(opts);
  // Atomic replace: write to a unique tmp file, then rename over `final`.
  // rename(2) is atomic within a filesystem — concurrent readers see either
  // the old complete file or the new complete file, never a half-written one.
  const tmp = `${final}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await rename(tmp, final);
}

export function createResourceCache<E>(opts: ResourceCacheOptions): ResourceCache<E> {
  validateCorpId(opts.corpId);

  // Per-instance serialization: every read-modify-write (upsert, evict)
  // chains onto this promise to prevent lost-update races from concurrent
  // tool invocations within the same MCP server process.
  let writeChain: Promise<unknown> = Promise.resolve();
  function serialize<T>(fn: () => Promise<T>): Promise<T> {
    const next = writeChain.then(fn, fn);
    // Keep the chain alive past rejections — later ops still run (reads
    // recover from disk state).
    writeChain = next.catch(() => undefined);
    return next;
  }

  return {
    async list() {
      const file = await readCacheFile<E>(opts);
      return Object.values(file);
    },

    async get(id) {
      const file = await readCacheFile<E>(opts);
      return file[id];
    },

    upsert(id, updater) {
      return serialize(async () => {
        const file = await readCacheFile<E>(opts);
        const next = updater(file[id]);
        file[id] = next;
        await writeCacheFile(opts, file);
        return next;
      });
    },

    evict(id) {
      return serialize(async () => {
        const file = await readCacheFile<E>(opts);
        if (!(id in file)) return false;
        delete file[id];
        await writeCacheFile(opts, file);
        return true;
      });
    },
  };
}
