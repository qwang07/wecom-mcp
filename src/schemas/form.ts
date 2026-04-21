import { z } from "zod";

// ============================================================================
// FormReplyType — 14 values (specs.md §4.4 line 5219)
// Note discontinuities: 1,2,3,5,9,10,11,14,15,16,17,18,19,22 (no 4/6/7/8/12/13/20/21).
// ============================================================================

export const FormReplyTypeSchema = z.union([
  z.literal(1), // 文本 text
  z.literal(2), // 单选 single select
  z.literal(3), // 多选 multi select
  z.literal(5), // 位置 location
  z.literal(9), // 图片 image
  z.literal(10), // 文件 file
  z.literal(11), // 日期 date
  z.literal(14), // 时间 time
  z.literal(15), // 下拉列表 dropdown
  z.literal(16), // 体温 temperature
  z.literal(17), // 签名 signature
  z.literal(18), // 部门 department
  z.literal(19), // 成员 member
  z.literal(22), // 时长 duration
]);
export type FormReplyType = z.infer<typeof FormReplyTypeSchema>;

// ============================================================================
// Per-question settings (discriminated under QuestionExtendSetting, spec §4.4 5273-5342)
// ============================================================================

export const TextQuestionSettingSchema = z
  .object({
    validation_type: z
      .union([
        z.literal(0),
        z.literal(1),
        z.literal(2),
        z.literal(3),
        z.literal(4),
        z.literal(5),
        z.literal(6),
      ])
      .optional(),
    validation_detail: z
      .union([
        z.literal(1),
        z.literal(2),
        z.literal(3),
        z.literal(4),
        z.literal(5),
        z.literal(6),
        z.literal(7),
        z.literal(8),
        z.literal(9),
        z.literal(10),
        z.literal(11),
      ])
      .optional(),
    char_len: z.number().optional(),
    number_min: z.number().optional(),
    number_max: z.number().optional(),
  })
  .passthrough();
export type TextQuestionSetting = z.infer<typeof TextQuestionSettingSchema>;

export const RadioQuestionSettingSchema = z
  .object({ add_other_option: z.boolean().optional() })
  .passthrough();
export type RadioQuestionSetting = z.infer<typeof RadioQuestionSettingSchema>;

export const CheckboxQuestionSettingSchema = z
  .object({
    add_other_option: z.boolean().optional(),
    type: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).optional(),
    number: z.number().optional(),
  })
  .passthrough();
export type CheckboxQuestionSetting = z.infer<typeof CheckboxQuestionSettingSchema>;

export const LocationQuestionSettingSchema = z
  .object({
    location_type: z
      .union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
      .optional(),
    distance_type: z
      .union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)])
      .optional(),
  })
  .passthrough();
export type LocationQuestionSetting = z.infer<typeof LocationQuestionSettingSchema>;

export const UploadLimitSchema = z
  .object({
    count_limit_type: z.union([z.literal(0), z.literal(1)]).optional(),
    count: z.number().int().min(1).max(9).optional(),
    max_size: z.number().int().max(3000).optional(),
  })
  .passthrough();
export type UploadLimit = z.infer<typeof UploadLimitSchema>;

export const ImageQuestionSettingSchema = z
  .object({
    camera_only: z.boolean().optional(),
    upload_image_limit: UploadLimitSchema.optional(),
  })
  .passthrough();
export type ImageQuestionSetting = z.infer<typeof ImageQuestionSettingSchema>;

export const FileQuestionSettingSchema = z
  .object({ upload_file_limit: UploadLimitSchema.optional() })
  .passthrough();
export type FileQuestionSetting = z.infer<typeof FileQuestionSettingSchema>;

export const DateQuestionSettingSchema = z
  .object({
    date_format_type: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
  })
  .passthrough();
export type DateQuestionSetting = z.infer<typeof DateQuestionSettingSchema>;

export const TimeQuestionSettingSchema = z
  .object({
    time_format_type: z.union([z.literal(0), z.literal(1)]).optional(),
  })
  .passthrough();
export type TimeQuestionSetting = z.infer<typeof TimeQuestionSettingSchema>;

export const TemperatureQuestionSettingSchema = z
  .object({
    unit_type: z.union([z.literal(0), z.literal(1)]).optional(),
  })
  .passthrough();
export type TemperatureQuestionSetting = z.infer<typeof TemperatureQuestionSettingSchema>;

export const DeptQuestionSettingSchema = z
  .object({ allow_multiple_selection: z.boolean().optional() })
  .passthrough();
export type DeptQuestionSetting = z.infer<typeof DeptQuestionSettingSchema>;

export const MemberQuestionSettingSchema = z
  .object({ allow_multiple_selection: z.boolean().optional() })
  .passthrough();
export type MemberQuestionSetting = z.infer<typeof MemberQuestionSettingSchema>;

export const DurationQuestionSettingSchema = z
  .object({
    time_scale: z.union([z.literal(1), z.literal(2)]).optional(),
    date_type: z.union([z.literal(1), z.literal(2)]).optional(),
    day_range: z.number().int().min(1).max(24).optional(),
  })
  .passthrough();
export type DurationQuestionSetting = z.infer<typeof DurationQuestionSettingSchema>;

// ============================================================================
// QuestionExtendSetting — oneof container with 12 optional sub-fields
// (discriminator is the owning question's reply_type; exactly ONE sub-field
//  is populated per the reply_type table in specs.md §4.4 line 5257).
// Dropdown (15) and signature (17) have no extend settings.
// ============================================================================

export const QuestionExtendSettingSchema = z
  .object({
    text_setting: TextQuestionSettingSchema.optional(),
    radio_setting: RadioQuestionSettingSchema.optional(),
    checkbox_setting: CheckboxQuestionSettingSchema.optional(),
    location_setting: LocationQuestionSettingSchema.optional(),
    image_setting: ImageQuestionSettingSchema.optional(),
    file_setting: FileQuestionSettingSchema.optional(),
    date_setting: DateQuestionSettingSchema.optional(),
    time_setting: TimeQuestionSettingSchema.optional(),
    temperature_setting: TemperatureQuestionSettingSchema.optional(),
    department_setting: DeptQuestionSettingSchema.optional(),
    member_setting: MemberQuestionSettingSchema.optional(),
    duration_setting: DurationQuestionSettingSchema.optional(),
  })
  .passthrough();
export type QuestionExtendSetting = z.infer<typeof QuestionExtendSettingSchema>;

// ============================================================================
// Form-level settings (specs.md §4.4 lines 5357-5389)
// ============================================================================

export const FillOutAuthSchema = z.union([z.literal(0), z.literal(1), z.literal(4)]);
export type FillOutAuth = z.infer<typeof FillOutAuthSchema>;

export const RepeatTypeSchema = z.union([z.literal(0), z.literal(1), z.literal(2)]);
export type RepeatType = z.infer<typeof RepeatTypeSchema>;

export const ForkFinishTypeSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
export type ForkFinishType = z.infer<typeof ForkFinishTypeSchema>;

export const FormStatReqTypeSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);
export type FormStatReqType = z.infer<typeof FormStatReqTypeSchema>;
