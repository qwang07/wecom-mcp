import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createResourceCache } from "../../../src/util/resource-cache";

/**
 * Tests for the generic ResourceCache factory (T-H.0).
 *
 * This is the shared implementation that backs approval/drive/doc caches.
 * Invariants it enforces:
 *   - corpId path-traversal guard
 *   - atomic tmp + rename writes
 *   - per-instance writeChain serialization
 *   - malformed/missing file → empty cache
 *   - per-instance isolation (different filename in same dir)
 *
 * Each test uses its own tmpdir; production path
 * (~/.wecom-mcp/<corp>/<file>.json) is NOT touched.
 */

interface TestEntry {
  id: string;
  name?: string;
  ts?: number;
}

function newTmpDir(): string {
  return mkdtempSync(join(tmpdir(), "resource-cache-test-"));
}

const common = (dir: string, filename = "entries.json") => ({
  corpId: "corp_a",
  cacheDir: dir,
  filename,
});

describe("createResourceCache — empty state", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test("list() on empty cache returns []", async () => {
    const cache = createResourceCache<TestEntry>(common(dir));
    expect(await cache.list()).toEqual([]);
  });

  test("get(unknown) returns undefined", async () => {
    const cache = createResourceCache<TestEntry>(common(dir));
    expect(await cache.get("missing")).toBeUndefined();
  });
});

describe("createResourceCache — upsert", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test("upsert inserts new entry, returns it", async () => {
    const cache = createResourceCache<TestEntry>(common(dir));
    const got = await cache.upsert("one", () => ({ id: "one", name: "Alice" }));
    expect(got).toEqual({ id: "one", name: "Alice" });
    expect(await cache.get("one")).toEqual({ id: "one", name: "Alice" });
  });

  test("upsert updater receives prior entry on second call", async () => {
    const cache = createResourceCache<TestEntry>(common(dir));
    await cache.upsert("one", () => ({ id: "one", name: "v1" }));
    const seen: (TestEntry | undefined)[] = [];
    await cache.upsert("one", (existing) => {
      seen.push(existing);
      return { id: "one", name: "v2" };
    });
    expect(seen).toEqual([{ id: "one", name: "v1" }]);
    expect((await cache.get("one"))?.name).toBe("v2");
  });

  test("upsert updater receives undefined on first call", async () => {
    const cache = createResourceCache<TestEntry>(common(dir));
    let seen: TestEntry | undefined = { id: "sentinel" };
    await cache.upsert("one", (existing) => {
      seen = existing;
      return { id: "one" };
    });
    expect(seen).toBeUndefined();
  });
});

describe("createResourceCache — evict", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test("evict on existing id returns true and removes", async () => {
    const cache = createResourceCache<TestEntry>(common(dir));
    await cache.upsert("one", () => ({ id: "one" }));
    expect(await cache.evict("one")).toBe(true);
    expect(await cache.get("one")).toBeUndefined();
  });

  test("evict on unknown id returns false (idempotent)", async () => {
    const cache = createResourceCache<TestEntry>(common(dir));
    expect(await cache.evict("missing")).toBe(false);
  });
});

describe("createResourceCache — corpId path-traversal guard", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test.each([
    ["contains ..", "../escape"],
    ["contains /", "a/b"],
    ["contains backslash", "a\\b"],
    ["contains NUL", "a\0b"],
    ["empty string", ""],
  ])("rejects corpId that %s", (_desc, corpId) => {
    expect(() =>
      createResourceCache<TestEntry>({
        corpId,
        cacheDir: dir,
        filename: "entries.json",
      }),
    ).toThrow(/corp_id/i);
  });

  test("accepts valid WeCom-style corpId", () => {
    expect(() =>
      createResourceCache<TestEntry>({
        corpId: "ww1a4ab26cac30f5dd",
        cacheDir: dir,
        filename: "entries.json",
      }),
    ).not.toThrow();
  });
});

describe("createResourceCache — atomic writes + writeChain serialization", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test("20 parallel upserts all persist (no lost updates)", async () => {
    const cache = createResourceCache<TestEntry>(common(dir));
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        cache.upsert(`e${i}`, () => ({ id: `e${i}`, ts: i })),
      ),
    );
    const list = await cache.list();
    expect(list).toHaveLength(20);
  });

  test("mixed upsert/evict in parallel converge to consistent state", async () => {
    const cache = createResourceCache<TestEntry>(common(dir));
    await cache.upsert("a", () => ({ id: "a" }));
    await Promise.all([
      cache.upsert("a", () => ({ id: "a", name: "A-new" })),
      cache.evict("a"),
      cache.upsert("b", () => ({ id: "b", name: "B" })),
    ]);
    // Either evict ran last (a gone) or upsert ran last (a present).
    // Deterministic under writeChain: FIFO → upsert-a-new, then evict, then
    // upsert-b. So `a` should be gone, `b` should be present.
    expect(await cache.get("a")).toBeUndefined();
    expect((await cache.get("b"))?.name).toBe("B");
  });

  test("no stale .tmp files remain after writes", async () => {
    const cache = createResourceCache<TestEntry>(common(dir));
    await cache.upsert("one", () => ({ id: "one" }));
    await cache.upsert("one", () => ({ id: "one", name: "updated" }));
    await cache.evict("one");
    const fs = await import("node:fs/promises");
    const files = await fs.readdir(join(dir, "corp_a"));
    const leftover = files.filter((f) => f.includes(".tmp-"));
    expect(leftover).toEqual([]);
  });
});

describe("createResourceCache — filename + corp isolation", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test("different filename in same corp dir → independent data", async () => {
    const a = createResourceCache<TestEntry>({ corpId: "corp_a", cacheDir: dir, filename: "type-a.json" });
    const b = createResourceCache<TestEntry>({ corpId: "corp_a", cacheDir: dir, filename: "type-b.json" });
    await a.upsert("x", () => ({ id: "x", name: "A-only" }));
    expect(await a.list()).toHaveLength(1);
    expect(await b.list()).toEqual([]);
  });

  test("different corpId → separate directories", async () => {
    const a = createResourceCache<TestEntry>({ corpId: "corp_a", cacheDir: dir, filename: "e.json" });
    const b = createResourceCache<TestEntry>({ corpId: "corp_b", cacheDir: dir, filename: "e.json" });
    await a.upsert("x", () => ({ id: "x", name: "A" }));
    await b.upsert("x", () => ({ id: "x", name: "B" }));
    expect((await a.get("x"))?.name).toBe("A");
    expect((await b.get("x"))?.name).toBe("B");
  });
});

describe("createResourceCache — persistence + malformed tolerance", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test("second factory reads entries written by first", async () => {
    const first = createResourceCache<TestEntry>(common(dir));
    await first.upsert("one", () => ({ id: "one", name: "Persisted" }));
    const second = createResourceCache<TestEntry>(common(dir));
    expect((await second.get("one"))?.name).toBe("Persisted");
  });

  test("malformed file treated as empty; next write recovers", async () => {
    const fs = await import("node:fs/promises");
    const corpDir = join(dir, "corp_a");
    await fs.mkdir(corpDir, { recursive: true });
    await fs.writeFile(join(corpDir, "entries.json"), "not valid json{{{", "utf8");
    const cache = createResourceCache<TestEntry>(common(dir));
    expect(await cache.list()).toEqual([]);
    await cache.upsert("recovered", () => ({ id: "recovered", name: "OK" }));
    expect(await cache.list()).toHaveLength(1);
  });

  test("JSON array (wrong shape) treated as empty", async () => {
    const fs = await import("node:fs/promises");
    const corpDir = join(dir, "corp_a");
    await fs.mkdir(corpDir, { recursive: true });
    await fs.writeFile(join(corpDir, "entries.json"), "[1, 2, 3]", "utf8");
    const cache = createResourceCache<TestEntry>(common(dir));
    expect(await cache.list()).toEqual([]);
  });
});
