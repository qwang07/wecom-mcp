import { describe, expect, test } from "bun:test";
import {
  paginateAll,
  paginateAllCursor,
  type CursorPage,
  type OffsetPage,
} from "../../../src/util/pagination";

describe("paginateAll (offset)", () => {
  test("single page with has_more=false returns all items", async () => {
    const page: OffsetPage<number> = { items: [1, 2, 3], has_more: false };
    const fetchPage = async () => page;
    const items = await paginateAll(fetchPage, { offset: 0 }, (prev, next) => ({
      ...prev,
      offset: next,
    }));
    expect(items).toEqual([1, 2, 3]);
  });

  test("drains multiple pages using next offset", async () => {
    const pages: OffsetPage<number>[] = [
      { items: [1, 2], has_more: true, next: 2 },
      { items: [3, 4], has_more: true, next: 4 },
      { items: [5], has_more: false },
    ];
    const calls: { offset: number }[] = [];
    let i = 0;
    const fetchPage = async (p: { offset: number }) => {
      calls.push(p);
      return pages[i++]!;
    };
    const items = await paginateAll(fetchPage, { offset: 0 }, (prev, next) => ({
      ...prev,
      offset: next,
    }));
    expect(items).toEqual([1, 2, 3, 4, 5]);
    expect(calls.map((c) => c.offset)).toEqual([0, 2, 4]);
  });

  test("throws when has_more=true but next is absent (malformed)", async () => {
    const page: OffsetPage<number> = { items: [1], has_more: true };
    const fetchPage = async () => page;
    await expect(
      paginateAll(fetchPage, { offset: 0 }, (prev, next) => ({
        ...prev,
        offset: next,
      }))
    ).rejects.toThrow(/has_more=true/);
  });
});

describe("paginateAllCursor", () => {
  test("single page with no next_cursor returns all items", async () => {
    const page: CursorPage<string> = { items: ["a", "b"] };
    const items = await paginateAllCursor(
      async () => page,
      { cursor: "" },
      (prev, c) => ({ ...prev, cursor: c })
    );
    expect(items).toEqual(["a", "b"]);
  });

  test("drains multiple pages via next_cursor", async () => {
    const pages: CursorPage<string>[] = [
      { items: ["a", "b"], next_cursor: "c1" },
      { items: ["c", "d"], next_cursor: "c2" },
      { items: ["e"] },
    ];
    const cursors: string[] = [];
    let i = 0;
    const items = await paginateAllCursor(
      async (p: { cursor: string }) => {
        cursors.push(p.cursor);
        return pages[i++]!;
      },
      { cursor: "" },
      (prev, c) => ({ ...prev, cursor: c })
    );
    expect(items).toEqual(["a", "b", "c", "d", "e"]);
    expect(cursors).toEqual(["", "c1", "c2"]);
  });
});
