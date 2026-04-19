import { describe, expect, test } from "bun:test";
import {
  alignToDayEnd,
  alignToDayStart,
  alignToHalfDay,
  toUnixMillisString,
  toUnixSeconds,
} from "../../../src/util/time";

describe("toUnixSeconds", () => {
  test("Date → seconds", () => {
    const d = new Date("2024-01-15T14:30:00Z");
    expect(toUnixSeconds(d)).toBe(Math.floor(d.getTime() / 1000));
  });

  test("number (ms) → seconds", () => {
    expect(toUnixSeconds(1705328200000)).toBe(1705328200);
  });
});

describe("toUnixMillisString", () => {
  test("Date → ms string", () => {
    const d = new Date("2024-01-15T14:30:00Z");
    expect(toUnixMillisString(d)).toBe(String(d.getTime()));
  });

  test("number (ms) → ms string", () => {
    expect(toUnixMillisString(1705328200123)).toBe("1705328200123");
  });
});

describe("alignToDayStart (Asia/Shanghai)", () => {
  test("2024-01-15T14:30:00+08:00 → 2024-01-15T00:00:00+08:00 seconds", () => {
    // +08:00 14:30 ≡ UTC 06:30 = epoch 1705300200
    // day start in SH ≡ UTC 2024-01-14T16:00:00Z = epoch 1705248000
    const input = new Date("2024-01-15T14:30:00+08:00");
    expect(alignToDayStart(input)).toBe(1705248000);
  });

  test("accepts numeric ms input", () => {
    expect(alignToDayStart(1705328200000)).toBe(1705248000);
  });
});

describe("alignToDayEnd (Asia/Shanghai)", () => {
  test("returns 23:59:59 of the same SH day", () => {
    const input = new Date("2024-01-15T14:30:00+08:00");
    // 2024-01-15T23:59:59+08:00 → UTC 2024-01-15T15:59:59Z = 1705334399
    expect(alignToDayEnd(input)).toBe(1705334399);
  });
});

describe("alignToHalfDay (Asia/Shanghai)", () => {
  test("AM → 00:00:00 SH", () => {
    const input = new Date("2024-01-15T14:30:00+08:00");
    expect(alignToHalfDay(input, "AM")).toBe(1705248000);
  });

  test("PM → 12:00:00 SH", () => {
    const input = new Date("2024-01-15T14:30:00+08:00");
    // 2024-01-15T12:00:00+08:00 → UTC 04:00:00Z = 1705291200
    expect(alignToHalfDay(input, "PM")).toBe(1705291200);
  });
});
