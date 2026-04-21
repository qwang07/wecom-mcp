import { describe, expect, test } from "bun:test";
import {
  FillOutAuthSchema,
  ForkFinishTypeSchema,
  FormReplyTypeSchema,
  FormStatReqTypeSchema,
  QuestionExtendSettingSchema,
  RepeatTypeSchema,
} from "../../../src/schemas/form";

describe("FormReplyTypeSchema — 14 values with gaps", () => {
  test("accepts 1,2,3,5,9,10,11,14,15,16,17,18,19,22", () => {
    const valid = [1, 2, 3, 5, 9, 10, 11, 14, 15, 16, 17, 18, 19, 22];
    expect(valid).toHaveLength(14);
    for (const v of valid) expect(FormReplyTypeSchema.safeParse(v).success).toBe(true);
  });

  test("rejects values in the gaps (4, 6, 7, 8, 12, 13, 20, 21)", () => {
    for (const v of [4, 6, 7, 8, 12, 13, 20, 21]) {
      expect(FormReplyTypeSchema.safeParse(v).success).toBe(false);
    }
  });
});

describe("QuestionExtendSettingSchema — oneof with 12 sub-fields", () => {
  test("empty object accepted (no extend setting needed)", () => {
    expect(QuestionExtendSettingSchema.safeParse({}).success).toBe(true);
  });

  test("text_setting with validation_type + validation_detail + char_len", () => {
    expect(
      QuestionExtendSettingSchema.safeParse({
        text_setting: { validation_type: 5, validation_detail: 9, number_min: 0, number_max: 100 },
      }).success,
    ).toBe(true);
  });

  test("radio_setting with add_other_option", () => {
    expect(
      QuestionExtendSettingSchema.safeParse({ radio_setting: { add_other_option: true } }).success,
    ).toBe(true);
  });

  test("checkbox_setting with type + number boundaries", () => {
    expect(
      QuestionExtendSettingSchema.safeParse({
        checkbox_setting: { type: 3, number: 2 },
      }).success,
    ).toBe(true);
  });

  test("image_setting with nested upload_image_limit.count boundary (1..9)", () => {
    expect(
      QuestionExtendSettingSchema.safeParse({
        image_setting: {
          camera_only: true,
          upload_image_limit: { count_limit_type: 1, count: 9, max_size: 3000 },
        },
      }).success,
    ).toBe(true);
  });

  test("image_setting rejects upload_image_limit.count=10 (out of range)", () => {
    expect(
      QuestionExtendSettingSchema.safeParse({
        image_setting: { upload_image_limit: { count: 10 } },
      }).success,
    ).toBe(false);
  });

  test("file_setting with upload_file_limit", () => {
    expect(
      QuestionExtendSettingSchema.safeParse({
        file_setting: { upload_file_limit: { count: 5 } },
      }).success,
    ).toBe(true);
  });

  test("duration_setting with time_scale + date_type + day_range boundaries", () => {
    expect(
      QuestionExtendSettingSchema.safeParse({
        duration_setting: { time_scale: 2, date_type: 2, day_range: 8 },
      }).success,
    ).toBe(true);
  });

  test("duration_setting day_range=25 rejected (out of 1..24)", () => {
    expect(
      QuestionExtendSettingSchema.safeParse({
        duration_setting: { day_range: 25 },
      }).success,
    ).toBe(false);
  });
});

describe("Form-level enums", () => {
  test("FillOutAuth 0 | 1 | 4 (no 2, 3)", () => {
    expect(FillOutAuthSchema.safeParse(0).success).toBe(true);
    expect(FillOutAuthSchema.safeParse(1).success).toBe(true);
    expect(FillOutAuthSchema.safeParse(4).success).toBe(true);
    expect(FillOutAuthSchema.safeParse(2).success).toBe(false);
    expect(FillOutAuthSchema.safeParse(3).success).toBe(false);
  });

  test("RepeatType 0|1|2", () => {
    for (const v of [0, 1, 2]) expect(RepeatTypeSchema.safeParse(v).success).toBe(true);
    expect(RepeatTypeSchema.safeParse(3).success).toBe(false);
  });

  test("ForkFinishType 0..4", () => {
    for (let i = 0; i <= 4; i++) expect(ForkFinishTypeSchema.safeParse(i).success).toBe(true);
    expect(ForkFinishTypeSchema.safeParse(5).success).toBe(false);
    expect(ForkFinishTypeSchema.safeParse(-1).success).toBe(false);
  });

  test("FormStatReqType 1|2|3", () => {
    for (const v of [1, 2, 3]) expect(FormStatReqTypeSchema.safeParse(v).success).toBe(true);
    expect(FormStatReqTypeSchema.safeParse(0).success).toBe(false);
    expect(FormStatReqTypeSchema.safeParse(4).success).toBe(false);
  });
});
