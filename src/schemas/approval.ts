import { z } from "zod";
import { alignToHalfDay } from "../util/time";
import { LangTextSchema } from "./common";

// ============================================================================
// ControlType — 19 values (17 writable + Formula/PunchCorrection read-only)
// ============================================================================

export const ControlTypeSchema = z.enum([
  "Text",
  "Textarea",
  "Number",
  "Money",
  "Date",
  "Selector",
  "Contact",
  "Tips",
  "File",
  "Table",
  "Location",
  "RelatedApproval",
  "DateRange",
  "PhoneNumber",
  "Vacation",
  "Attendance",
  "BankAccount",
  "Formula",
  "PunchCorrection",
]);
export type ControlType = z.infer<typeof ControlTypeSchema>;

// ============================================================================
// SpStatus + related status enums
// ============================================================================

export const SpStatusSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(6),
  z.literal(7),
  z.literal(10),
]);
export type SpStatus = z.infer<typeof SpStatusSchema>;

export const SpRecordStatusSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(11),
  z.literal(12),
  z.literal(13),
]);
export type SpRecordStatus = z.infer<typeof SpRecordStatusSchema>;

export const ProcessNodeSpStatusSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(11),
  z.literal(12),
  z.literal(13),
  z.literal(14),
  z.literal(15),
]);
export type ProcessNodeSpStatus = z.infer<typeof ProcessNodeSpStatusSchema>;

// ============================================================================
// Control property (shared base)
// ============================================================================

// Base property shape sans control literal; variants narrow `control` to a literal.
// `title` ≤40 chars, `placeholder` ≤80 chars — enforced at tool input layer, not here.
const controlPropertyBase = {
  id: z.string(),
  title: z.array(LangTextSchema),
  placeholder: z.array(LangTextSchema).optional(),
  require: z.union([z.literal(0), z.literal(1)]).optional(),
  un_print: z.union([z.literal(0), z.literal(1)]).optional(),
};

export const ControlPropertySchema = z
  .object({ control: ControlTypeSchema, ...controlPropertyBase })
  .passthrough();
export type ControlProperty = z.infer<typeof ControlPropertySchema>;

function prop<T extends readonly [ControlType, ...ControlType[]]>(types: T) {
  return z.object({ control: z.enum(types), ...controlPropertyBase }).passthrough();
}

// ============================================================================
// Write-side per-control config schemas (for ControlDefinition / create_template)
// ============================================================================

export const DateConfigSchema = z.object({
  date: z.object({ type: z.enum(["day", "hour"]) }),
});
export type DateConfig = z.infer<typeof DateConfigSchema>;

export const SelectorOptionSchema = z.object({
  key: z.string(),
  value: LangTextSchema,
});
export type SelectorOption = z.infer<typeof SelectorOptionSchema>;

export const SelectorConfigSchema = z.object({
  selector: z.object({
    type: z.enum(["single", "multi"]),
    options: z.array(SelectorOptionSchema),
  }),
});
export type SelectorConfig = z.infer<typeof SelectorConfigSchema>;

export const ContactConfigSchema = z.object({
  contact: z.object({
    type: z.enum(["single", "multi"]),
    mode: z.enum(["user", "department"]),
  }),
});
export type ContactConfig = z.infer<typeof ContactConfigSchema>;

export const TipsSubTextSchema = z.object({
  type: z.union([z.literal(1), z.literal(2)]),
  content: z
    .object({
      plain_text: z.object({ content: z.string() }).optional(),
      link: z.object({ title: z.string(), url: z.string() }).optional(),
    })
    .passthrough(),
});
export type TipsSubText = z.infer<typeof TipsSubTextSchema>;

export const TipsContentItemSchema = z.object({
  text: z.object({ sub_text: z.array(TipsSubTextSchema) }),
  lang: z.enum(["zh_CN", "en"]),
});
export type TipsContentItem = z.infer<typeof TipsContentItemSchema>;

export const TipsConfigSchema = z.object({
  tips: z.object({ tips_content: z.array(TipsContentItemSchema) }),
});
export type TipsConfig = z.infer<typeof TipsConfigSchema>;

export const FileConfigSchema = z.object({
  file: z.object({ is_only_photo: z.union([z.literal(0), z.literal(1)]) }),
});
export type FileConfig = z.infer<typeof FileConfigSchema>;

export const LocationConfigSchema = z.object({
  location: z.object({ distance: z.union([z.literal(100), z.literal(200), z.literal(300)]) }),
});
export type LocationConfig = z.infer<typeof LocationConfigSchema>;

export const RelatedApprovalConfigSchema = z.object({
  related_approval: z.object({ template_id: z.array(z.string()) }),
});
export type RelatedApprovalConfig = z.infer<typeof RelatedApprovalConfigSchema>;

export const DateRangeConfigSchema = z.object({
  date_range: z.object({
    type: z.enum(["hour", "halfday"]),
    official_holiday: z.union([z.literal(0), z.literal(1)]),
    perday_duration: z.number().int().min(1).max(86400),
  }),
});
export type DateRangeConfig = z.infer<typeof DateRangeConfigSchema>;

export const AttendanceConfigSchema = z.object({
  attendance: z.object({
    type: z.union([z.literal(3), z.literal(4), z.literal(5)]),
    date_range: z.object({
      type: z.enum(["halfday", "hour"]),
      official_holiday: z.union([z.literal(0), z.literal(1)]),
      perday_duration: z.number().int().min(1).max(86400),
    }),
  }),
});
export type AttendanceConfig = z.infer<typeof AttendanceConfigSchema>;

export const EmptyConfigSchema = z.object({}).strict();
export type EmptyConfig = z.infer<typeof EmptyConfigSchema>;

// ============================================================================
// ControlDefinition — 11 write-side variants (discriminated by property.control)
// Note: uses z.lazy for Table recursion.
// ============================================================================

// ControlDefinition type is derived from ControlDefinitionSchema at the bottom
// (after z.lazy is unwound). See `export type ControlDefinition = ...` below.

export interface TableConfig {
  table: {
    print_format: 0 | 1;
    children: ControlDefinition[];
  };
}

export const TableConfigSchema: z.ZodType<TableConfig> = z.lazy(() =>
  z.object({
    table: z.object({
      print_format: z.union([z.literal(0), z.literal(1)]),
      children: z.array(ControlDefinitionSchema),
    }),
  }),
);

// Named variant schemas give precise literal-narrowed TS types via z.infer.
const ControlDefVariantEmpty = z.object({
  property: prop(["Text", "Textarea", "Number", "Money", "PhoneNumber", "BankAccount", "Vacation"]),
  config: EmptyConfigSchema,
});
const ControlDefVariantDate = z.object({ property: prop(["Date"]), config: DateConfigSchema });
const ControlDefVariantSelector = z.object({ property: prop(["Selector"]), config: SelectorConfigSchema });
const ControlDefVariantContact = z.object({ property: prop(["Contact"]), config: ContactConfigSchema });
const ControlDefVariantTips = z.object({ property: prop(["Tips"]), config: TipsConfigSchema });
const ControlDefVariantFile = z.object({ property: prop(["File"]), config: FileConfigSchema });
// Table variant lazy-defined below to enable recursion.
const ControlDefVariantLocation = z.object({ property: prop(["Location"]), config: LocationConfigSchema });
const ControlDefVariantRelatedApproval = z.object({ property: prop(["RelatedApproval"]), config: RelatedApprovalConfigSchema });
const ControlDefVariantDateRange = z.object({ property: prop(["DateRange"]), config: DateRangeConfigSchema });
const ControlDefVariantAttendance = z.object({ property: prop(["Attendance"]), config: AttendanceConfigSchema });

export type ControlDefinition =
  | z.infer<typeof ControlDefVariantEmpty>
  | z.infer<typeof ControlDefVariantDate>
  | z.infer<typeof ControlDefVariantSelector>
  | z.infer<typeof ControlDefVariantContact>
  | z.infer<typeof ControlDefVariantTips>
  | z.infer<typeof ControlDefVariantFile>
  | { property: { control: "Table" } & Omit<ControlProperty, "control">; config: TableConfig }
  | z.infer<typeof ControlDefVariantLocation>
  | z.infer<typeof ControlDefVariantRelatedApproval>
  | z.infer<typeof ControlDefVariantDateRange>
  | z.infer<typeof ControlDefVariantAttendance>;

export const ControlDefinitionSchema: z.ZodType<ControlDefinition> = z.lazy(() =>
  z.union([
    ControlDefVariantEmpty,
    ControlDefVariantDate,
    ControlDefVariantSelector,
    ControlDefVariantContact,
    ControlDefVariantTips,
    ControlDefVariantFile,
    z.object({ property: prop(["Table"]), config: TableConfigSchema }),
    ControlDefVariantLocation,
    ControlDefVariantRelatedApproval,
    ControlDefVariantDateRange,
    ControlDefVariantAttendance,
  ]),
);

// ============================================================================
// Template-side read extras
// ============================================================================

export const OptionRelationSchema = z.object({
  key: z.string(),
  relation_list: z.array(
    z.object({
      related_control_id: z.string(),
      action: z.literal(1),
    }),
  ),
});
export type OptionRelation = z.infer<typeof OptionRelationSchema>;

export const VacationItemSchema = z.object({
  id: z.number(),
  name: z.array(LangTextSchema),
});
export type VacationItem = z.infer<typeof VacationItemSchema>;

export const TemplateSelectorConfigSchema = z.object({
  selector: z
    .object({
      type: z.enum(["single", "multi"]),
      exp_type: z.number().optional(),
      options: z.array(
        z.object({
          key: z.string(),
          value: z.array(LangTextSchema),
        }),
      ),
      op_relations: z.array(OptionRelationSchema).optional(),
    })
    .passthrough(),
});
export type TemplateSelectorConfig = z.infer<typeof TemplateSelectorConfigSchema>;

export interface TemplateTableConfig {
  table: {
    print_format?: 0 | 1;
    children: TemplateControlDefinition[];
    stat_field?: string[];
  };
}

export const TemplateTableConfigSchema: z.ZodType<TemplateTableConfig> = z.lazy(() =>
  z.object({
    table: z
      .object({
        print_format: z.union([z.literal(0), z.literal(1)]).optional(),
        children: z.array(TemplateControlDefinitionSchema),
        stat_field: z.array(z.string()).optional(),
      })
      .passthrough(),
  }),
);

export const TemplateVacationConfigSchema = z.object({
  vacation_list: z.object({ item: z.array(VacationItemSchema) }),
});
export type TemplateVacationConfig = z.infer<typeof TemplateVacationConfigSchema>;

export const TemplateAttendanceConfigSchema = z.object({
  attendance: z
    .object({
      type: z.union([z.literal(1), z.literal(3), z.literal(4), z.literal(5)]),
      date_range: z
        .object({
          type: z.enum(["halfday", "hour"]),
          official_holiday: z.union([z.literal(0), z.literal(1)]).optional(),
          perday_duration: z.number().int().optional(),
        })
        .passthrough(),
    })
    .passthrough(),
});
export type TemplateAttendanceConfig = z.infer<typeof TemplateAttendanceConfigSchema>;

export const TemplateFormulaConfigSchema = z.object({ formula: z.record(z.unknown()).optional() });
export type TemplateFormulaConfig = z.infer<typeof TemplateFormulaConfigSchema>;

// ============================================================================
// TemplateControlDefinition — 13 read-side variants
// ============================================================================

// Named variant schemas for TemplateControlDefinition (read-side)
const TemplateCDVariantEmpty = z.object({
  property: prop(["Text", "Textarea", "Number", "Money", "PhoneNumber", "BankAccount"]),
  config: EmptyConfigSchema,
});
const TemplateCDVariantDate = z.object({ property: prop(["Date"]), config: DateConfigSchema });
const TemplateCDVariantSelector = z.object({ property: prop(["Selector"]), config: TemplateSelectorConfigSchema });
const TemplateCDVariantContact = z.object({ property: prop(["Contact"]), config: ContactConfigSchema });
const TemplateCDVariantTips = z.object({ property: prop(["Tips"]), config: TipsConfigSchema });
const TemplateCDVariantFile = z.object({ property: prop(["File"]), config: FileConfigSchema });
const TemplateCDVariantLocation = z.object({ property: prop(["Location"]), config: LocationConfigSchema });
const TemplateCDVariantRelatedApproval = z.object({ property: prop(["RelatedApproval"]), config: RelatedApprovalConfigSchema });
const TemplateCDVariantDateRange = z.object({ property: prop(["DateRange"]), config: DateRangeConfigSchema });
const TemplateCDVariantAttendance = z.object({ property: prop(["Attendance"]), config: TemplateAttendanceConfigSchema });
const TemplateCDVariantVacation = z.object({ property: prop(["Vacation"]), config: TemplateVacationConfigSchema });
const TemplateCDVariantFormula = z.object({ property: prop(["Formula"]), config: TemplateFormulaConfigSchema });

export type TemplateControlDefinition =
  | z.infer<typeof TemplateCDVariantEmpty>
  | z.infer<typeof TemplateCDVariantDate>
  | z.infer<typeof TemplateCDVariantSelector>
  | z.infer<typeof TemplateCDVariantContact>
  | z.infer<typeof TemplateCDVariantTips>
  | z.infer<typeof TemplateCDVariantFile>
  | { property: { control: "Table" } & Omit<ControlProperty, "control">; config: TemplateTableConfig }
  | z.infer<typeof TemplateCDVariantLocation>
  | z.infer<typeof TemplateCDVariantRelatedApproval>
  | z.infer<typeof TemplateCDVariantDateRange>
  | z.infer<typeof TemplateCDVariantAttendance>
  | z.infer<typeof TemplateCDVariantVacation>
  | z.infer<typeof TemplateCDVariantFormula>;

export const TemplateControlDefinitionSchema: z.ZodType<TemplateControlDefinition> = z.lazy(() =>
  z.union([
    TemplateCDVariantEmpty,
    TemplateCDVariantDate,
    TemplateCDVariantSelector,
    TemplateCDVariantContact,
    TemplateCDVariantTips,
    TemplateCDVariantFile,
    z.object({ property: prop(["Table"]), config: TemplateTableConfigSchema }),
    TemplateCDVariantLocation,
    TemplateCDVariantRelatedApproval,
    TemplateCDVariantDateRange,
    TemplateCDVariantAttendance,
    TemplateCDVariantVacation,
    TemplateCDVariantFormula,
  ]),
);

// ============================================================================
// Read-side value shapes (ControlInstance — 18 variants)
// ============================================================================

export const TextValueSchema = z.object({ text: z.string() });
export type TextValue = z.infer<typeof TextValueSchema>;

export const NumberValueSchema = z.object({ new_number: z.string() });
export type NumberValue = z.infer<typeof NumberValueSchema>;

export const MoneyValueSchema = z.object({ new_money: z.string() });
export type MoneyValue = z.infer<typeof MoneyValueSchema>;

export const DateValueSchema = z
  .object({
    type: z.enum(["day", "hour"]),
    s_timestamp: z.string(),
    timezone_info: z
      .object({ zone_offset: z.string(), zone_desc: z.string() })
      .optional(),
  })
  .passthrough();
export type DateValue = z.infer<typeof DateValueSchema>;

export const SelectorValueSchema = z.object({
  selector: z.object({
    type: z.enum(["single", "multi"]),
    options: z.array(
      z.object({ key: z.string(), value: z.array(LangTextSchema) }),
    ),
  }),
});
export type SelectorValue = z.infer<typeof SelectorValueSchema>;

export const ContactMembersValueSchema = z.object({
  members: z.array(z.object({ userid: z.string(), name: z.string() })),
});
export type ContactMembersValue = z.infer<typeof ContactMembersValueSchema>;

export const ContactDepartmentsValueSchema = z.object({
  departments: z.array(z.object({ openapi_id: z.string(), name: z.string() })),
});
export type ContactDepartmentsValue = z.infer<typeof ContactDepartmentsValueSchema>;

export const TipsValueSchema = z.object({
  new_tips: z.object({ tips_content: z.array(TipsContentItemSchema) }),
});
export type TipsValue = z.infer<typeof TipsValueSchema>;

export const FileValueSchema = z.object({
  files: z.array(z.object({ file_id: z.string() }).passthrough()),
});
export type FileValue = z.infer<typeof FileValueSchema>;

export const SliceInfoSchema = z.object({
  duration: z.number(),
  state: z.union([z.literal(1), z.literal(2)]),
  day_items: z.array(z.object({ daytime: z.number(), duration: z.number() })),
});
export type SliceInfo = z.infer<typeof SliceInfoSchema>;

export const VacationValueSchema = z.object({
  vacation: z.object({
    selector: z
      .object({
        type: z.literal("single"),
        options: z.array(
          z.object({ key: z.string(), value: z.array(LangTextSchema) }),
        ),
        exp_type: z.number().optional(),
      })
      .passthrough(),
    attendance: z
      .object({
        date_range: z.object({
          type: z.enum(["hour", "halfday"]),
          new_begin: z.number(),
          new_end: z.number(),
          new_duration: z.number(),
        }),
        type: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
        slice_info: SliceInfoSchema.optional(),
      })
      .passthrough(),
  }),
});
export type VacationValue = z.infer<typeof VacationValueSchema>;

export const AttendanceValueSchema = z.object({
  attendance: z
    .object({
      date_range: z.object({
        type: z.enum(["halfday", "hour"]),
        new_begin: z.number(),
        new_end: z.number(),
        new_duration: z.number(),
      }),
      type: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
      slice_info: SliceInfoSchema.optional(),
    })
    .passthrough(),
});
export type AttendanceValue = z.infer<typeof AttendanceValueSchema>;

export const PunchCorrectionValueSchema = z.object({
  punch_correction: z
    .object({
      state: z.string(),
      time: z.number(),
      version: z.number(),
      daymonthyear: z.number(),
    })
    .passthrough(),
});
export type PunchCorrectionValue = z.infer<typeof PunchCorrectionValueSchema>;

export const DateRangeValueSchema = z.object({
  date_range: z
    .object({
      type: z.enum(["halfday", "hour"]),
      new_begin: z.number(),
      new_end: z.number(),
      new_duration: z.number(),
      perday_duration: z.number().optional(),
      timezone_info: z
        .object({ zone_offset: z.string(), zone_desc: z.string() })
        .optional(),
    })
    .passthrough(),
});
export type DateRangeValue = z.infer<typeof DateRangeValueSchema>;

export const LocationValueSchema = z.object({
  location: z
    .object({
      latitude: z.string(),
      longitude: z.string(),
      title: z.string(),
      address: z.string(),
      time: z.number(),
    })
    .passthrough(),
});
export type LocationValue = z.infer<typeof LocationValueSchema>;

export const RelatedApprovalValueSchema = z.object({
  related_approval: z.array(
    z
      .object({
        template_names: z.array(LangTextSchema),
        sp_status: SpStatusSchema,
        name: z.string(),
        create_time: z.number(),
        sp_no: z.string(),
      })
      .passthrough(),
  ),
});
export type RelatedApprovalValue = z.infer<typeof RelatedApprovalValueSchema>;

export const FormulaValueSchema = z.object({ formula: z.object({ value: z.string() }) });
export type FormulaValue = z.infer<typeof FormulaValueSchema>;

export const BankAccountValueSchema = z.object({
  bank_account: z
    .object({
      account_type: z.union([z.literal(1), z.literal(2)]),
      account_name: z.string(),
      account_number: z.string(),
      remark: z.string(),
      bank: z
        .object({
          bank_alias: z.string(),
          bank_alias_code: z.string(),
          province: z.string(),
          province_code: z.number(),
          city: z.string(),
          city_code: z.number(),
          bank_branch_name: z.string(),
          bank_branch_id: z.string(),
        })
        .passthrough(),
    })
    .passthrough(),
});
export type BankAccountValue = z.infer<typeof BankAccountValueSchema>;

// Table recursion via z.lazy
export interface TableValue {
  children: Array<{ list: ControlInstance[] }>;
}

export const TableValueSchema: z.ZodType<TableValue> = z.lazy(() =>
  z.object({
    children: z.array(z.object({ list: z.array(ControlInstanceSchema) })),
  }),
);

export const BaseControlInstanceSchema = z
  .object({
    control: ControlTypeSchema,
    id: z.string(),
    title: z.array(LangTextSchema),
    hidden: z.literal(1).optional(),
  })
  .passthrough();
export type BaseControlInstance = z.infer<typeof BaseControlInstanceSchema>;

function inst<T extends readonly [ControlType, ...ControlType[]]>(types: T) {
  return z.object({
    control: z.enum(types),
    id: z.string(),
    title: z.array(LangTextSchema),
    hidden: z.literal(1).optional(),
  });
}

// Named variant schemas for ControlInstance (18 variants)
const CIText = inst(["Text", "Textarea", "PhoneNumber"]).extend({ value: TextValueSchema });
const CINumber = inst(["Number"]).extend({ value: NumberValueSchema });
const CIMoney = inst(["Money"]).extend({ value: MoneyValueSchema });
const CIDate = inst(["Date"]).extend({ value: DateValueSchema });
const CISelector = inst(["Selector"]).extend({ value: SelectorValueSchema });
const CIContact = inst(["Contact"]).extend({
  value: z.union([ContactMembersValueSchema, ContactDepartmentsValueSchema]),
});
const CITips = inst(["Tips"]).extend({ value: TipsValueSchema });
const CIFile = inst(["File"]).extend({ value: FileValueSchema });
// Table variant is z.lazy to support recursion.
const CIVacation = inst(["Vacation"]).extend({ value: VacationValueSchema });
const CIAttendance = inst(["Attendance"]).extend({ value: AttendanceValueSchema });
const CIPunchCorrection = inst(["PunchCorrection"]).extend({ value: PunchCorrectionValueSchema });
const CIDateRange = inst(["DateRange"]).extend({ value: DateRangeValueSchema });
const CILocation = inst(["Location"]).extend({ value: LocationValueSchema });
const CIRelatedApproval = inst(["RelatedApproval"]).extend({ value: RelatedApprovalValueSchema });
const CIFormula = inst(["Formula"]).extend({ value: FormulaValueSchema });
const CIBankAccount = inst(["BankAccount"]).extend({ value: BankAccountValueSchema });

type _InstBase = z.infer<typeof CIText>; // helper: { control: literal, id, title, hidden? }
type _InstBaseNoValue = Omit<_InstBase, "value">;
type _InstTable = Omit<_InstBaseNoValue, "control"> & { control: "Table"; value: TableValue };

export type ControlInstance =
  | z.infer<typeof CIText>
  | z.infer<typeof CINumber>
  | z.infer<typeof CIMoney>
  | z.infer<typeof CIDate>
  | z.infer<typeof CISelector>
  | z.infer<typeof CIContact>
  | z.infer<typeof CITips>
  | z.infer<typeof CIFile>
  | _InstTable
  | z.infer<typeof CIVacation>
  | z.infer<typeof CIAttendance>
  | z.infer<typeof CIPunchCorrection>
  | z.infer<typeof CIDateRange>
  | z.infer<typeof CILocation>
  | z.infer<typeof CIRelatedApproval>
  | z.infer<typeof CIFormula>
  | z.infer<typeof CIBankAccount>;

export const ControlInstanceSchema: z.ZodType<ControlInstance> = z.lazy(() =>
  z.union([
    CIText,
    CINumber,
    CIMoney,
    CIDate,
    CISelector,
    CIContact,
    CITips,
    CIFile,
    inst(["Table"]).extend({ value: TableValueSchema }),
    CIVacation,
    CIAttendance,
    CIPunchCorrection,
    CIDateRange,
    CILocation,
    CIRelatedApproval,
    CIFormula,
    CIBankAccount,
  ]),
);

// ============================================================================
// Apply-side value shapes (ApplyControlValue — 15 variants)
// ============================================================================

export const ApplyTextValueSchema = TextValueSchema;
export type ApplyTextValue = TextValue;

export const ApplyNumberValueSchema = NumberValueSchema;
export type ApplyNumberValue = NumberValue;

export const ApplyMoneyValueSchema = MoneyValueSchema;
export type ApplyMoneyValue = MoneyValue;

export const ApplyDateValueSchema = z.object({
  date: z.object({
    type: z.enum(["day", "hour"]),
    s_timestamp: z.string(),
  }),
});
export type ApplyDateValue = z.infer<typeof ApplyDateValueSchema>;

export const ApplySelectorValueSchema = z.object({
  selector: z.object({
    type: z.enum(["single", "multi"]),
    options: z.array(z.object({ key: z.string() })),
  }),
});
export type ApplySelectorValue = z.infer<typeof ApplySelectorValueSchema>;

export const ApplyContactMembersValueSchema = ContactMembersValueSchema;
export type ApplyContactMembersValue = ContactMembersValue;

export const ApplyContactDepartmentsValueSchema = ContactDepartmentsValueSchema;
export type ApplyContactDepartmentsValue = ContactDepartmentsValue;

export const ApplyFileValueSchema = z.object({
  files: z
    .array(
      z
        .object({
          file_id: z.string(),
          file_name: z.string().optional(),
          file_size: z.number().optional(),
          file_type: z.string().optional(),
          file_url: z.string().optional(),
        })
        .passthrough(),
    )
    .max(6),
});
export type ApplyFileValue = z.infer<typeof ApplyFileValueSchema>;

export const ApplyDateRangeValueSchema = z.object({
  date_range: z.object({
    type: z.enum(["halfday", "hour"]),
    new_begin: z.number(),
    new_end: z.number(),
    new_duration: z.number(),
  }),
});
export type ApplyDateRangeValue = z.infer<typeof ApplyDateRangeValueSchema>;

export const ApplySliceInfoSchema = z.object({
  day_items: z.array(z.object({ daytime: z.number(), duration: z.number() })),
});
export type ApplySliceInfo = z.infer<typeof ApplySliceInfoSchema>;

export const ApplyVacationValueSchema = z.object({
  vacation: z.object({
    selector: z.object({
      type: z.literal("single"),
      options: z.array(
        z.object({
          key: z.string(),
          value: z.array(LangTextSchema).optional(),
        }),
      ),
      exp_type: z.number().optional(),
    }),
    attendance: z.object({
      date_range: z.object({
        type: z.enum(["hour", "halfday"]),
        new_begin: z.number(),
        new_end: z.number(),
        new_duration: z.number(),
      }),
      type: z.literal(1),
    }),
  }),
});
export type ApplyVacationValue = z.infer<typeof ApplyVacationValueSchema>;

export const ApplyAttendanceValueSchema = z.object({
  attendance: z.object({
    date_range: z.object({
      type: z.enum(["halfday", "hour"]),
      new_begin: z.number(),
      new_end: z.number(),
      new_duration: z.number().optional(),
    }),
    type: z.union([z.literal(1), z.literal(3), z.literal(4), z.literal(5)]),
    slice_info: ApplySliceInfoSchema.optional(),
  }),
});
export type ApplyAttendanceValue = z.infer<typeof ApplyAttendanceValueSchema>;

export const ApplyLocationValueSchema = LocationValueSchema;
export type ApplyLocationValue = LocationValue;

export const ApplyRelatedApprovalValueSchema = z.object({
  related_approval: z.array(z.object({ sp_no: z.string() })),
});
export type ApplyRelatedApprovalValue = z.infer<typeof ApplyRelatedApprovalValueSchema>;

export const ApplyBankAccountValueSchema = BankAccountValueSchema;
export type ApplyBankAccountValue = BankAccountValue;

export interface ApplyTableValue {
  children: Array<{ list: ApplyControlInstance[] }>;
}

export const ApplyTableValueSchema: z.ZodType<ApplyTableValue> = z.lazy(() =>
  z.object({
    children: z.array(z.object({ list: z.array(ApplyControlInstanceSchema) })),
  }),
);

export const ApplyControlValueSchema: z.ZodType<
  | ApplyTextValue
  | ApplyNumberValue
  | ApplyMoneyValue
  | ApplyDateValue
  | ApplySelectorValue
  | ApplyContactMembersValue
  | ApplyContactDepartmentsValue
  | ApplyFileValue
  | ApplyTableValue
  | ApplyDateRangeValue
  | ApplyVacationValue
  | ApplyAttendanceValue
  | ApplyLocationValue
  | ApplyRelatedApprovalValue
  | ApplyBankAccountValue
> = z.lazy(() =>
  z.union([
    ApplyTextValueSchema,
    ApplyNumberValueSchema,
    ApplyMoneyValueSchema,
    ApplyDateValueSchema,
    ApplySelectorValueSchema,
    ApplyContactMembersValueSchema,
    ApplyContactDepartmentsValueSchema,
    ApplyFileValueSchema,
    ApplyTableValueSchema,
    ApplyDateRangeValueSchema,
    ApplyVacationValueSchema,
    ApplyAttendanceValueSchema,
    ApplyLocationValueSchema,
    ApplyRelatedApprovalValueSchema,
    ApplyBankAccountValueSchema,
  ]),
);

export interface ApplyControlInstance {
  control: ControlType;
  id: string;
  value: unknown;
}

export const ApplyControlInstanceSchema: z.ZodType<ApplyControlInstance> = z.lazy(() =>
  z.object({
    control: ControlTypeSchema,
    id: z.string(),
    value: ApplyControlValueSchema,
  }),
);

// ============================================================================
// Process / approval flow schemas
// ============================================================================

export const ProcessNodeConfigSchema = z.object({
  type: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  apv_rel: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  userid: z.array(z.string()),
});
export type ProcessNodeConfig = z.infer<typeof ProcessNodeConfigSchema>;

export const ProcessConfigSchema = z.object({
  node_list: z.array(ProcessNodeConfigSchema),
});
export type ProcessConfig = z.infer<typeof ProcessConfigSchema>;

export const SummaryLineSchema = z.object({
  summary_info: z.array(LangTextSchema),
});
export type SummaryLine = z.infer<typeof SummaryLineSchema>;

export const ApproverDetailSchema = z
  .object({
    approver: z.object({ userid: z.string() }),
    speech: z.string(),
    sp_status: SpRecordStatusSchema,
    sptime: z.number(),
    media_id: z.array(z.string()),
  })
  .passthrough();
export type ApproverDetail = z.infer<typeof ApproverDetailSchema>;

export const SpRecordSchema = z
  .object({
    sp_status: SpRecordStatusSchema,
    approverattr: z.union([z.literal(1), z.literal(2)]),
    details: z.array(ApproverDetailSchema),
  })
  .passthrough();
export type SpRecord = z.infer<typeof SpRecordSchema>;

export const ProcessSubNodeSchema = z
  .object({
    userid: z.string(),
    speech: z.string(),
    sp_yj: ProcessNodeSpStatusSchema,
    sptime: z.number(),
    media_ids: z.array(z.string()),
  })
  .passthrough();
export type ProcessSubNode = z.infer<typeof ProcessSubNodeSchema>;

export const ProcessNodeSchema = z
  .object({
    node_type: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    sp_status: ProcessNodeSpStatusSchema,
    apv_rel: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    sub_node_list: z.array(ProcessSubNodeSchema),
  })
  .passthrough();
export type ProcessNode = z.infer<typeof ProcessNodeSchema>;

export const ApprovalCommentSchema = z
  .object({
    commentUserInfo: z.object({ userid: z.string() }),
    commenttime: z.number(),
    commentcontent: z.string(),
    commentid: z.string(),
    media_id: z.array(z.string()),
  })
  .passthrough();
export type ApprovalComment = z.infer<typeof ApprovalCommentSchema>;

export const ApprovalDetailSchema = z
  .object({
    sp_no: z.string(),
    sp_name: z.string(),
    sp_status: SpStatusSchema,
    template_id: z.string(),
    apply_time: z.number(),
    applyer: z
      .object({ userid: z.string(), partyid: z.string() })
      .passthrough()
      .optional(),
    batch_applyer: z.object({ userid: z.string() }).passthrough().optional(),
    sp_record: z.array(SpRecordSchema),
    notifyer: z.array(z.object({ userid: z.string() }).passthrough()),
    apply_data: z.object({ contents: z.array(ControlInstanceSchema) }),
    comments: z.array(ApprovalCommentSchema),
    process_list: z
      .object({ node_list: z.array(ProcessNodeSchema) })
      .passthrough()
      .optional(),
  })
  .passthrough();
export type ApprovalDetail = z.infer<typeof ApprovalDetailSchema>;

// ============================================================================
// List-instances filter enums
// ============================================================================

export const ApprovalFilterKeySchema = z.enum([
  "template_id",
  "creator",
  "department",
  "sp_status",
  "record_type",
]);
export type ApprovalFilterKey = z.infer<typeof ApprovalFilterKeySchema>;

export const ApprovalFilterSchema = z.object({
  key: ApprovalFilterKeySchema,
  value: z.string(),
});
export type ApprovalFilter = z.infer<typeof ApprovalFilterSchema>;

export const RecordTypeSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
  z.literal(8),
  z.literal(9),
]);
export type RecordType = z.infer<typeof RecordTypeSchema>;

// ============================================================================
// CreateTemplate / UpdateTemplate input validation (shared constraints)
// ============================================================================

const TEMPLATE_NAME_TEXT_MAX = 40;
const CONTROL_TITLE_TEXT_MAX = 40;
const CONTROL_PLACEHOLDER_TEXT_MAX = 80;
const CONTROL_ID_REGEX = /^[A-Za-z][A-Za-z0-9]*-[A-Za-z0-9_]+$/;

function validateLangTextMaxLen(
  arr: Array<{ text: string }>,
  max: number,
  ctx: z.RefinementCtx,
  pathPrefix: (string | number)[],
): void {
  arr.forEach((lt, i) => {
    if (lt.text.length > max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `text exceeds ${max} chars (got ${lt.text.length})`,
        path: [...pathPrefix, i, "text"],
      });
    }
  });
}

// Structural shape used by post-parse refinements. Loose on purpose: after the
// underlying union schema accepts the value, `property.*` fields are known
// non-undefined; passthrough() widens z.infer to `unknown` on known keys so
// refinements reach into the value via this narrower local alias.
interface ControlShape {
  readonly property: {
    control: ControlType;
    id: string;
    title: Array<{ text: string; lang: string }>;
    placeholder?: Array<{ text: string; lang: string }>;
  };
  readonly config?: unknown;
}

function walkControls(
  controls: readonly ControlShape[],
  visit: (c: ControlShape, path: (string | number)[]) => void,
  pathPrefix: (string | number)[] = [],
): void {
  controls.forEach((c, i) => {
    const path = [...pathPrefix, i];
    visit(c, path);
    if (c.property.control === "Table") {
      const children = (c.config as { table?: { children?: unknown } } | undefined)?.table
        ?.children;
      if (Array.isArray(children)) {
        walkControls(children as readonly ControlShape[], visit, [
          ...path,
          "config",
          "table",
          "children",
        ]);
      }
    }
  });
}

function refineControlDefinitions(
  controls: readonly ControlShape[],
  ctx: z.RefinementCtx,
  rootPath: (string | number)[],
): void {
  // Per-control: title/placeholder length, id format
  walkControls(controls, (c, path) => {
    const p = c.property;
    validateLangTextMaxLen(p.title, CONTROL_TITLE_TEXT_MAX, ctx, [...path, "property", "title"]);
    if (Array.isArray(p.placeholder)) {
      validateLangTextMaxLen(
        p.placeholder,
        CONTROL_PLACEHOLDER_TEXT_MAX,
        ctx,
        [...path, "property", "placeholder"],
      );
    }
    if (!CONTROL_ID_REGEX.test(p.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `control id must match <ControlType>-<suffix> (got "${p.id}")`,
        path: [...path, "property", "id"],
      });
    }
  });

  // Cross-control constraints on top-level list only (Table.children rules separately)
  const ids = new Set<string>();
  const titles = new Map<string, Set<string>>(); // lang -> set of texts
  let attendanceFamilyCount = 0;

  controls.forEach((c, i) => {
    const id = c.property.id;
    if (ids.has(id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `duplicate control id "${id}"`,
        path: [...rootPath, i, "property", "id"],
      });
    }
    ids.add(id);

    c.property.title.forEach((lt) => {
      const lang = lt.lang;
      let bag = titles.get(lang);
      if (!bag) {
        bag = new Set();
        titles.set(lang, bag);
      }
      if (bag.has(lt.text)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate control title "${lt.text}" (lang=${lang})`,
          path: [...rootPath, i, "property", "title"],
        });
      }
      bag.add(lt.text);
    });

    const ctype = c.property.control;
    if (ctype === "Vacation" || ctype === "Attendance") {
      attendanceFamilyCount += 1;
    }
  });

  if (attendanceFamilyCount > 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        "only ONE attendance-family control (Vacation OR Attendance) per template",
      path: [...rootPath],
    });
  }

  // Table.children cannot contain Table / Vacation / Attendance (recursive)
  function checkTableChildren(list: readonly ControlShape[], path: (string | number)[]): void {
    list.forEach((child, ci) => {
      const ct = child.property.control;
      if (ct === "Table" || ct === "Vacation" || ct === "Attendance") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Table.children cannot contain ${ct}`,
          path: [...path, ci, "property", "control"],
        });
      }
      // Defensive: if the LLM smuggles a Table under a Table, recurse into grand-children too.
      if (ct === "Table") {
        const grand = (child.config as { table?: { children?: unknown } } | undefined)?.table
          ?.children;
        if (Array.isArray(grand)) {
          checkTableChildren(grand as readonly ControlShape[], [
            ...path,
            ci,
            "config",
            "table",
            "children",
          ]);
        }
      }
    });
  }
  controls.forEach((c, i) => {
    if (c.property.control !== "Table") return;
    const children = (c.config as { table?: { children?: unknown } } | undefined)?.table?.children;
    if (!Array.isArray(children)) return;
    checkTableChildren(children as readonly ControlShape[], [
      ...rootPath,
      i,
      "config",
      "table",
      "children",
    ]);
  });
}

// Field-level zod schemas for tool inputSchema (ZodRawShape).
// Refines applied at the field scope so they're enforced by
// McpServer.registerTool's per-field validation pipeline.

export const TemplateNameFieldSchema = z
  .array(LangTextSchema)
  .min(1)
  .superRefine((arr, ctx) => {
    validateLangTextMaxLen(arr, TEMPLATE_NAME_TEXT_MAX, ctx, []);
  });

export const TemplateContentFieldSchema = z
  .object({
    controls: z.array(ControlDefinitionSchema).min(1),
  })
  .superRefine((val, ctx) => {
    refineControlDefinitions(val.controls as readonly ControlShape[], ctx, ["controls"]);
  });

// Composite whole-request schemas — useful for unit tests that exercise the
// full refine surface without going through the MCP tool layer.
export const CreateTemplateRequestSchema = z.object({
  template_name: TemplateNameFieldSchema,
  template_content: TemplateContentFieldSchema,
});
export type CreateTemplateRequestInput = z.infer<typeof CreateTemplateRequestSchema>;

export const UpdateTemplateRequestSchema = z.object({
  template_id: z.string().min(1),
  template_name: TemplateNameFieldSchema,
  template_content: TemplateContentFieldSchema,
});
export type UpdateTemplateRequestInput = z.infer<typeof UpdateTemplateRequestSchema>;

// ============================================================================
// ApplyEvent (approval_apply_event) input constraints
// ============================================================================

const SUMMARY_TEXT_MAX = 20;
const FORBIDDEN_APPLY_CONTROLS: ReadonlySet<ControlType> = new Set([
  "Tips",
  "Formula",
  "PunchCorrection",
]);

// Returns true if ts (in Asia/Shanghai) is exactly 00:00 or 12:00.
function isHalfDayAligned(ts: number): boolean {
  const ms = ts * 1000;
  return ts === alignToHalfDay(ms, "AM") || ts === alignToHalfDay(ms, "PM");
}

export const SummaryListFieldSchema = z
  .array(SummaryLineSchema)
  .min(1)
  .max(3)
  .superRefine((arr, ctx) => {
    arr.forEach((row, i) => {
      row.summary_info.forEach((lt, j) => {
        if (lt.text.length > SUMMARY_TEXT_MAX) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `summary text exceeds ${SUMMARY_TEXT_MAX} chars (got ${lt.text.length})`,
            path: [i, "summary_info", j, "text"],
          });
        }
      });
    });
  });

export const ApplyDataFieldSchema = z
  .object({
    contents: z.array(ApplyControlInstanceSchema).min(1),
  })
  .superRefine((val, ctx) => {
    val.contents.forEach((c, i) => {
      if (FORBIDDEN_APPLY_CONTROLS.has(c.control)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${c.control} is server-computed / read-only and MUST be omitted from apply_data.contents`,
          path: ["contents", i, "control"],
        });
      }

      // Halfday alignment check for Attendance / Vacation.
      if (c.control === "Attendance") {
        const att = (c.value as { attendance?: { date_range?: { type?: string; new_begin?: number; new_end?: number } } }).attendance;
        if (
          att?.date_range?.type === "halfday" &&
          typeof att.date_range.new_begin === "number" &&
          typeof att.date_range.new_end === "number"
        ) {
          if (!isHalfDayAligned(att.date_range.new_begin)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Attendance halfday new_begin must be aligned to 00:00 or 12:00 (Asia/Shanghai). Use alignToHalfDay utility.`,
              path: ["contents", i, "value", "attendance", "date_range", "new_begin"],
            });
          }
          if (!isHalfDayAligned(att.date_range.new_end)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Attendance halfday new_end must be aligned to 00:00 or 12:00 (Asia/Shanghai). Use alignToHalfDay utility.`,
              path: ["contents", i, "value", "attendance", "date_range", "new_end"],
            });
          }
        }
      }
      if (c.control === "Vacation") {
        const vac = (c.value as { vacation?: { attendance?: { date_range?: { type?: string; new_begin?: number; new_end?: number } } } }).vacation;
        const dr = vac?.attendance?.date_range;
        if (
          dr?.type === "halfday" &&
          typeof dr.new_begin === "number" &&
          typeof dr.new_end === "number"
        ) {
          if (!isHalfDayAligned(dr.new_begin)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Vacation halfday new_begin must be aligned to 00:00 or 12:00 (Asia/Shanghai). Use alignToHalfDay utility.`,
              path: ["contents", i, "value", "vacation", "attendance", "date_range", "new_begin"],
            });
          }
          if (!isHalfDayAligned(dr.new_end)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Vacation halfday new_end must be aligned to 00:00 or 12:00 (Asia/Shanghai). Use alignToHalfDay utility.`,
              path: ["contents", i, "value", "vacation", "attendance", "date_range", "new_end"],
            });
          }
        }
      }
    });
  });

// ============================================================================
// ListInstances (approval_list_instances) input constraints
// ============================================================================

export const MAX_LIST_TIME_SPAN_SECONDS = 31 * 24 * 60 * 60; // 2_678_400

export const UnixSecondsStringSchema = z
  .string()
  .regex(/^\d+$/, "must be a Unix-seconds string");

export const ListInstancesRequestSchema = z
  .object({
    starttime: UnixSecondsStringSchema,
    endtime: UnixSecondsStringSchema,
    new_cursor: z.string(),
    size: z.number().int().min(1).max(100),
    filters: z.array(ApprovalFilterSchema).optional(),
  })
  .superRefine((val, ctx) => {
    const start = Number(val.starttime);
    const end = Number(val.endtime);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return; // regex already enforces
    if (end <= start) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "endtime must be strictly greater than starttime",
        path: ["endtime"],
      });
      return;
    }
    if (end - start > MAX_LIST_TIME_SPAN_SECONDS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `time span must be <= 31 days (${MAX_LIST_TIME_SPAN_SECONDS} seconds); got ${end - start}`,
        path: ["endtime"],
      });
    }
  });
export type ListInstancesRequestInput = z.infer<typeof ListInstancesRequestSchema>;
// Note: the composite schema above is NOT consumed by the MCP tool path (which
// uses ZodRawShape + handler-level cross-field check per approval-tools.ts).
// Reserved for direct non-MCP consumers (bulk tooling, CLI). If no consumer
// materializes by end-of-Phase-E, consider removal or align with apply_event's
// similar pattern (ApplyEventRequestSchema).

export const ApplyEventRequestSchema = z
  .object({
    creator_userid: z.string().min(1),
    template_id: z.string().min(1),
    use_template_approver: z.union([z.literal(0), z.literal(1)]),
    choose_department: z.number().int().nonnegative().optional(),
    process: ProcessConfigSchema.optional(),
    apply_data: ApplyDataFieldSchema,
    summary_list: SummaryListFieldSchema,
  })
  .superRefine((val, ctx) => {
    if (val.use_template_approver === 0 && !val.process) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "process is required when use_template_approver=0",
        path: ["process"],
      });
    }
  });
export type ApplyEventRequestInput = z.infer<typeof ApplyEventRequestSchema>;
