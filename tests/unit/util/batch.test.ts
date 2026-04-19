import { describe, test, expect } from "bun:test";
import { chunkBatch, BATCH_LIMITS } from "../../../src/util/batch";

describe("chunkBatch", () => {
  test("empty input returns empty array", () => {
    expect(chunkBatch([], 10)).toEqual([]);
  });

  test("input at limit returns single chunk", () => {
    const items = [1, 2, 3, 4, 5];
    expect(chunkBatch(items, 5)).toEqual([[1, 2, 3, 4, 5]]);
  });

  test("input below limit returns single chunk", () => {
    const items = [1, 2, 3];
    expect(chunkBatch(items, 5)).toEqual([[1, 2, 3]]);
  });

  test("input exactly twice the limit returns two equal chunks", () => {
    const items = [1, 2, 3, 4];
    expect(chunkBatch(items, 2)).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  test("input above limit returns N chunks with last possibly smaller", () => {
    const items = [1, 2, 3, 4, 5, 6, 7];
    expect(chunkBatch(items, 3)).toEqual([
      [1, 2, 3],
      [4, 5, 6],
      [7],
    ]);
  });

  test("preserves element order within and across chunks", () => {
    const items = ["a", "b", "c", "d", "e"];
    const chunks = chunkBatch(items, 2);
    expect(chunks.flat()).toEqual(items);
  });

  test("works with object array", () => {
    const items = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(chunkBatch(items, 2)).toEqual([
      [{ id: 1 }, { id: 2 }],
      [{ id: 3 }],
    ]);
  });

  test("does not mutate input array", () => {
    const items = [1, 2, 3, 4];
    const snapshot = [...items];
    chunkBatch(items, 2);
    expect(items).toEqual(snapshot);
  });

  test("throws when size is not a positive integer", () => {
    expect(() => chunkBatch([1, 2], 0)).toThrow();
    expect(() => chunkBatch([1, 2], -1)).toThrow();
  });
});

describe("BATCH_LIMITS", () => {
  test("contains all documented per-endpoint keys", () => {
    // Keys from §2.8.2
    const expectedKeys = [
      "approvalApplyEvent",
      "recordAdd",
      "recordUpdate",
      "recordDelete",
      "fieldAdd",
      "getFormAnswer",
      "driveFileDelete",
      "driveFileMove",
      "docFieldGroupUpdate",
      "docMemberUpdate",
      "docEditContent",
      "docEditSheet",
    ];
    for (const key of expectedKeys) {
      expect(key in BATCH_LIMITS).toBe(true);
    }
  });

  test("documented hard caps match §2.8.2", () => {
    expect(BATCH_LIMITS.approvalApplyEvent).toBe(1);
    expect(BATCH_LIMITS.recordAdd).toBe(500);
    expect(BATCH_LIMITS.recordUpdate).toBe(500);
    expect(BATCH_LIMITS.recordDelete).toBe(500);
    expect(BATCH_LIMITS.fieldAdd).toBe(150);
    expect(BATCH_LIMITS.getFormAnswer).toBe(100);
    expect(BATCH_LIMITS.docFieldGroupUpdate).toBe(100);
    expect(BATCH_LIMITS.docMemberUpdate).toBe(100);
    expect(BATCH_LIMITS.docEditContent).toBe(30);
    expect(BATCH_LIMITS.docEditSheet).toBe(5);
  });

  test("undocumented caps are undefined (not guessed)", () => {
    expect(BATCH_LIMITS.driveFileDelete).toBeUndefined();
    expect(BATCH_LIMITS.driveFileMove).toBeUndefined();
  });

  test("chunkBatch works correctly with BATCH_LIMITS values", () => {
    const items = Array.from({ length: 1001 }, (_, i) => i);
    // docEditContent limit = 30
    const chunks = chunkBatch(items, BATCH_LIMITS.docEditContent as number);
    expect(chunks.length).toBe(Math.ceil(1001 / 30));
    expect(chunks[0]?.length).toBe(30);
    expect(chunks[chunks.length - 1]?.length).toBe(1001 - 30 * Math.floor(1001 / 30));
  });
});
