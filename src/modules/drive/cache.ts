/**
 * Drive space registry (T-H.1).
 *
 * Thin facade over src/util/resource-cache.ts — adds typed write-through
 * for Drive space lifecycle:
 *   - recordCreate  (drive_create_space)     : new entry with created_at
 *   - recordUpdate  (drive_rename_space)     : refresh space_name
 *   - recordFetch   (drive_get_space_info)   : opportunistic upsert + snapshot
 *   - evict         (drive_dismiss_space)    : auto-called on successful dismiss
 *                                              (server really deleted the space)
 *                  OR (drive_evict_space_cache) : manual cleanup if out of sync
 *
 * Cache file: ~/.wecom-mcp/<corp_id>/drive-spaces.json
 * Schema: Record<spaceid, SpaceCacheEntry>
 */
import {
  createResourceCache,
  type ResourceCache,
} from "../../util/resource-cache";

export interface SpaceCacheEntry {
  spaceid: string;
  /** Most recently observed name — from create payload or fetched info. */
  space_name?: string;
  /** Unix ms — first observed via recordCreate. */
  created_at?: number;
  /** Unix ms — set/refreshed by recordFetch. */
  last_fetched_at?: number;
  /** Full `drive_get_space_info` response body (populated only on fetch). */
  snapshot?: unknown;
}

export interface SpaceCache {
  list(): Promise<SpaceCacheEntry[]>;
  get(spaceid: string): Promise<SpaceCacheEntry | undefined>;
  recordCreate(params: { spaceid: string; space_name: string }): Promise<void>;
  recordUpdate(params: { spaceid: string; space_name: string }): Promise<void>;
  recordFetch(params: {
    spaceid: string;
    space_name?: string;
    snapshot: unknown;
  }): Promise<void>;
  /** Remove entry. Returns true iff it existed. Idempotent. */
  evict(spaceid: string): Promise<boolean>;
}

export interface SpaceCacheOptions {
  corpId: string;
  cacheDir: string;
}

export function createSpaceCache(opts: SpaceCacheOptions): SpaceCache {
  const cache: ResourceCache<SpaceCacheEntry> = createResourceCache({
    corpId: opts.corpId,
    cacheDir: opts.cacheDir,
    filename: "drive-spaces.json",
  });

  return {
    list: () => cache.list(),
    get: (spaceid) => cache.get(spaceid),

    async recordCreate({ spaceid, space_name }) {
      await cache.upsert(spaceid, (existing) => ({
        ...existing,
        spaceid,
        space_name,
        created_at: existing?.created_at ?? Date.now(),
      }));
    },

    async recordUpdate({ spaceid, space_name }) {
      await cache.upsert(spaceid, (existing) => ({
        ...existing,
        spaceid,
        space_name,
      }));
    },

    async recordFetch({ spaceid, space_name, snapshot }) {
      await cache.upsert(spaceid, (existing) => ({
        ...existing,
        spaceid,
        ...(space_name !== undefined && { space_name }),
        snapshot,
        last_fetched_at: Date.now(),
      }));
    },

    evict: (spaceid) => cache.evict(spaceid),
  };
}
