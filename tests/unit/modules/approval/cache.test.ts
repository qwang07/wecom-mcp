import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTemplateCache } from "../../../../src/modules/approval/cache";

/**
 * Unit tests for the approval template registry (T-D.9).
 *
 * Cache is a tiny JSON file keyed by template_id. Tests use an isolated
 * temp directory per describe block; production path
 * (~/.wecom-mcp/<corp>/approval-templates.json) is NOT touched.
 */

function newTmpDir(): string {
  return mkdtempSync(join(tmpdir(), "wecom-cache-test-"));
}

describe("createTemplateCache — read before any write", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("list() on fresh cache returns []", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    expect(await cache.list()).toEqual([]);
  });

  test("get(unknown) returns undefined", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    expect(await cache.get("tpl_missing")).toBeUndefined();
  });
});

describe("createTemplateCache — recordCreate", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("inserts new entry with name + created_at", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await cache.recordCreate({ template_id: "tpl_1", name: "Leave" });
    const got = await cache.get("tpl_1");
    expect(got?.template_id).toBe("tpl_1");
    expect(got?.name).toBe("Leave");
    expect(typeof got?.created_at).toBe("number");
    expect(got?.last_fetched_at).toBeUndefined();
    expect(got?.definition).toBeUndefined();
  });

  test("list returns inserted entries", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await cache.recordCreate({ template_id: "tpl_1", name: "Leave" });
    await cache.recordCreate({ template_id: "tpl_2", name: "Travel" });
    const list = await cache.list();
    expect(list).toHaveLength(2);
    expect(list.map((e) => e.template_id).sort()).toEqual(["tpl_1", "tpl_2"]);
  });
});

describe("createTemplateCache — recordUpdate", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("refreshes name on existing entry; preserves created_at", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await cache.recordCreate({ template_id: "tpl_1", name: "Leave" });
    const before = await cache.get("tpl_1");
    await new Promise((r) => setTimeout(r, 5));
    await cache.recordUpdate({ template_id: "tpl_1", name: "Leave (v2)" });
    const after = await cache.get("tpl_1");
    expect(after?.name).toBe("Leave (v2)");
    expect(after?.created_at).toBe(before?.created_at); // preserved
  });

  test("creates stub entry when template was never recordCreated (rare)", async () => {
    // update came in for a template we didn't observe on create — still cache it.
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await cache.recordUpdate({ template_id: "tpl_orphan", name: "Orphan" });
    const got = await cache.get("tpl_orphan");
    expect(got?.name).toBe("Orphan");
    expect(got?.created_at).toBeUndefined(); // never observed on create
  });
});

describe("createTemplateCache — recordFetch (write-through for get_template)", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("upserts definition + last_fetched_at", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    const defn = { template_id: "tpl_1", template_names: [], template_content: { controls: [] } };
    await cache.recordFetch({
      template_id: "tpl_1",
      name_from_api: "Leave (latest)",
      definition: defn,
    });
    const got = await cache.get("tpl_1");
    expect(got?.name_from_api).toBe("Leave (latest)");
    expect(got?.definition).toEqual(defn);
    expect(typeof got?.last_fetched_at).toBe("number");
  });

  test("preserves prior created_at when fetching a previously-created template", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await cache.recordCreate({ template_id: "tpl_1", name: "Leave" });
    const before = await cache.get("tpl_1");
    await new Promise((r) => setTimeout(r, 5));
    await cache.recordFetch({
      template_id: "tpl_1",
      name_from_api: "Leave",
      definition: { x: 1 },
    });
    const after = await cache.get("tpl_1");
    expect(after?.created_at).toBe(before?.created_at);
    expect(after?.definition).toEqual({ x: 1 });
  });
});

describe("createTemplateCache — per-corp isolation", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("different corp_id → separate file, data does not leak", async () => {
    const a = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    const b = createTemplateCache({ corpId: "corp_b", cacheDir: dir });
    await a.recordCreate({ template_id: "tpl_1", name: "A-only" });
    expect(await a.list()).toHaveLength(1);
    expect(await b.list()).toEqual([]);
    await b.recordCreate({ template_id: "tpl_1", name: "B-only (same id)" });
    expect((await a.get("tpl_1"))?.name).toBe("A-only");
    expect((await b.get("tpl_1"))?.name).toBe("B-only (same id)");
  });
});

describe("createTemplateCache — persistence across factory calls", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("second factory reads entries written by first", async () => {
    const first = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await first.recordCreate({ template_id: "tpl_1", name: "Persisted" });
    const second = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    expect(await second.list()).toHaveLength(1);
    expect((await second.get("tpl_1"))?.name).toBe("Persisted");
  });
});

describe("createTemplateCache — evict (T-D.12)", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("evict on existing id returns true and removes the entry", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await cache.recordCreate({ template_id: "tpl_1", name: "Leave" });
    await cache.recordCreate({ template_id: "tpl_2", name: "Travel" });
    const removed = await cache.evict("tpl_1");
    expect(removed).toBe(true);
    expect(await cache.get("tpl_1")).toBeUndefined();
    expect((await cache.list()).map((e) => e.template_id)).toEqual(["tpl_2"]);
  });

  test("evict on unknown id returns false (idempotent — no error)", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await cache.recordCreate({ template_id: "tpl_1", name: "Leave" });
    const removed = await cache.evict("never_existed");
    expect(removed).toBe(false);
    // Existing entry untouched
    expect(await cache.get("tpl_1")).toBeDefined();
  });

  test("evict serialized with concurrent writes (no lost updates)", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await cache.recordCreate({ template_id: "tpl_keep", name: "Keep" });
    // Fire evict + 5 unrelated recordCreates in parallel.
    await Promise.all([
      cache.evict("tpl_keep"),
      cache.recordCreate({ template_id: "tpl_1", name: "T1" }),
      cache.recordCreate({ template_id: "tpl_2", name: "T2" }),
      cache.recordCreate({ template_id: "tpl_3", name: "T3" }),
      cache.recordCreate({ template_id: "tpl_4", name: "T4" }),
      cache.recordCreate({ template_id: "tpl_5", name: "T5" }),
    ]);
    const list = await cache.list();
    // Either evict ran first (5 entries: tpl_1..tpl_5) or evict ran after a
    // recordCreate of tpl_keep (still 5 since we never re-create it). Either
    // way: tpl_keep gone + 5 others present.
    expect(await cache.get("tpl_keep")).toBeUndefined();
    expect(list).toHaveLength(5);
    const ids = new Set(list.map((e) => e.template_id));
    for (let i = 1; i <= 5; i++) expect(ids.has(`tpl_${i}`)).toBe(true);
  });
});

describe("createTemplateCache — corpId path-traversal guard (C1)", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("corpId containing '..' is rejected at factory time", () => {
    expect(() =>
      createTemplateCache({ corpId: "../escape", cacheDir: dir }),
    ).toThrow(/corp_id/i);
  });

  test("corpId containing '/' is rejected", () => {
    expect(() =>
      createTemplateCache({ corpId: "a/b", cacheDir: dir }),
    ).toThrow(/corp_id/i);
  });

  test("corpId with backslash is rejected", () => {
    expect(() =>
      createTemplateCache({ corpId: "a\\b", cacheDir: dir }),
    ).toThrow(/corp_id/i);
  });

  test("corpId with NUL byte is rejected", () => {
    expect(() =>
      createTemplateCache({ corpId: "a\0b", cacheDir: dir }),
    ).toThrow(/corp_id/i);
  });

  test("empty corpId is rejected", () => {
    expect(() =>
      createTemplateCache({ corpId: "", cacheDir: dir }),
    ).toThrow(/corp_id/i);
  });

  test("valid WeCom-style corpId is accepted", () => {
    expect(() =>
      createTemplateCache({ corpId: "ww1a4ab26cac30f5dd", cacheDir: dir }),
    ).not.toThrow();
  });

  test("hyphens + underscores accepted", () => {
    expect(() =>
      createTemplateCache({ corpId: "corp-123_test", cacheDir: dir }),
    ).not.toThrow();
  });
});

describe("createTemplateCache — concurrent writes (I1)", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("parallel recordCreate calls do not lose updates", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    // Fire 20 parallel writes — any lost-update means fewer than 20 entries.
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        cache.recordCreate({
          template_id: `tpl_${i}`,
          name: `T${i}`,
        }),
      ),
    );
    const list = await cache.list();
    expect(list).toHaveLength(20);
    const ids = new Set(list.map((e) => e.template_id));
    for (let i = 0; i < 20; i++) expect(ids.has(`tpl_${i}`)).toBe(true);
  });

  test("mixed create/update/fetch in parallel all persisted", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await cache.recordCreate({ template_id: "tpl_base", name: "Base" });
    await Promise.all([
      cache.recordUpdate({ template_id: "tpl_base", name: "Base v2" }),
      cache.recordFetch({
        template_id: "tpl_base",
        definition: { x: 1 },
      }),
      cache.recordCreate({ template_id: "tpl_other", name: "Other" }),
    ]);
    const list = await cache.list();
    expect(list).toHaveLength(2);
    const base = await cache.get("tpl_base");
    // Last-write-wins on `name` vs `definition` — both fields should be set.
    expect(base?.definition).toEqual({ x: 1 });
    expect(typeof base?.last_fetched_at).toBe("number");
  });
});

describe("createTemplateCache — atomic replace (I1)", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("no stale .tmp files remain after writes", async () => {
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    await cache.recordCreate({ template_id: "tpl_1", name: "T" });
    await cache.recordUpdate({ template_id: "tpl_1", name: "T2" });
    const fs = await import("node:fs/promises");
    const files = await fs.readdir(join(dir, "corp_a"));
    const leftover = files.filter((f) => f.includes(".tmp-"));
    expect(leftover).toEqual([]);
  });
});

describe("createTemplateCache — malformed file resilience", () => {
  let dir: string;
  beforeEach(() => {
    dir = newTmpDir();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("invalid JSON file → treated as empty cache, next write succeeds", async () => {
    // Pre-populate the expected path with garbage
    const fs = await import("node:fs/promises");
    const path = join(dir, "corp_a", "approval-templates.json");
    await fs.mkdir(join(dir, "corp_a"), { recursive: true });
    await fs.writeFile(path, "not valid json{{{", "utf8");
    const cache = createTemplateCache({ corpId: "corp_a", cacheDir: dir });
    expect(await cache.list()).toEqual([]);
    await cache.recordCreate({ template_id: "tpl_1", name: "Recovered" });
    expect(await cache.list()).toHaveLength(1);
  });
});
