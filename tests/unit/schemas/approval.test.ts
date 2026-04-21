import { describe, expect, test } from "bun:test";
import {
  ApplyControlValueSchema,
  ApprovalDetailSchema,
  ApprovalFilterKeySchema,
  AttendanceConfigSchema,
  ControlDefinitionSchema,
  ControlInstanceSchema,
  ControlTypeSchema,
  DateConfigSchema,
  ProcessConfigSchema,
  RecordTypeSchema,
  SelectorConfigSchema,
  SpStatusSchema,
  SummaryLineSchema,
  TableConfigSchema,
  TemplateAttendanceConfigSchema,
  TemplateControlDefinitionSchema,
  TemplateSelectorConfigSchema,
  VacationItemSchema,
} from "../../../src/schemas/approval";

describe("ControlTypeSchema", () => {
  test("accepts all 19 control types", () => {
    for (const t of [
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
    ]) {
      expect(ControlTypeSchema.safeParse(t).success).toBe(true);
    }
  });

  test("rejects unknown type", () => {
    expect(ControlTypeSchema.safeParse("Unknown").success).toBe(false);
  });
});

describe("SpStatusSchema", () => {
  test("accepts 1/2/3/4/6/7/10 (note 5/8/9 omitted)", () => {
    for (const v of [1, 2, 3, 4, 6, 7, 10]) {
      expect(SpStatusSchema.safeParse(v).success).toBe(true);
    }
  });

  test("rejects 5, 8, 9", () => {
    for (const v of [5, 8, 9]) {
      expect(SpStatusSchema.safeParse(v).success).toBe(false);
    }
  });
});

describe("RecordTypeSchema", () => {
  test("accepts 1..9", () => {
    for (let i = 1; i <= 9; i++) expect(RecordTypeSchema.safeParse(i).success).toBe(true);
  });

  test("rejects 0 and 10", () => {
    expect(RecordTypeSchema.safeParse(0).success).toBe(false);
    expect(RecordTypeSchema.safeParse(10).success).toBe(false);
  });
});

describe("ApprovalFilterKeySchema", () => {
  test("accepts the 5 canonical keys", () => {
    for (const k of ["template_id", "creator", "department", "sp_status", "record_type"]) {
      expect(ApprovalFilterKeySchema.safeParse(k).success).toBe(true);
    }
  });

  test("rejects unknown key", () => {
    expect(ApprovalFilterKeySchema.safeParse("unknown").success).toBe(false);
  });
});

describe("Per-control config schemas (write side)", () => {
  test("DateConfig", () => {
    expect(DateConfigSchema.safeParse({ date: { type: "day" } }).success).toBe(true);
    expect(DateConfigSchema.safeParse({ date: { type: "hour" } }).success).toBe(true);
    expect(DateConfigSchema.safeParse({ date: { type: "week" } }).success).toBe(false);
  });

  test("SelectorConfig with single-option value (write-side, not array)", () => {
    const ok = SelectorConfigSchema.safeParse({
      selector: {
        type: "single",
        options: [{ key: "k1", value: { text: "opt1", lang: "zh_CN" } }],
      },
    });
    expect(ok.success).toBe(true);
  });

  test("AttendanceConfig rejects type=1 (read-only legacy only)", () => {
    const invalid = AttendanceConfigSchema.safeParse({
      attendance: {
        type: 1,
        date_range: { type: "halfday", official_holiday: 0, perday_duration: 28800 },
      },
    });
    expect(invalid.success).toBe(false);
  });

  test("AttendanceConfig accepts types 3/4/5 write-side", () => {
    for (const t of [3, 4, 5] as const) {
      const ok = AttendanceConfigSchema.safeParse({
        attendance: {
          type: t,
          date_range: { type: "halfday", official_holiday: 0, perday_duration: 28800 },
        },
      });
      expect(ok.success).toBe(true);
    }
  });

  test("TableConfig (recursive via z.lazy) accepts nested Text child", () => {
    const parsed = TableConfigSchema.safeParse({
      table: {
        print_format: 0,
        children: [
          {
            property: { control: "Text", id: "Text-01", title: [{ text: "t", lang: "zh_CN" }] },
            config: {},
          },
        ],
      },
    });
    expect(parsed.success).toBe(true);
  });
});

describe("ControlDefinitionSchema — write-side union (11 variants)", () => {
  test("Text (empty config)", () => {
    const ok = ControlDefinitionSchema.safeParse({
      property: { control: "Text", id: "Text-01", title: [{ text: "名称", lang: "zh_CN" }] },
      config: {},
    });
    expect(ok.success).toBe(true);
  });

  test("Vacation uses empty config (write side has no vacation_list)", () => {
    const ok = ControlDefinitionSchema.safeParse({
      property: { control: "Vacation", id: "Vacation-01", title: [{ text: "请假", lang: "zh_CN" }] },
      config: {},
    });
    expect(ok.success).toBe(true);
  });

  test("Selector needs selector config", () => {
    const ok = ControlDefinitionSchema.safeParse({
      property: { control: "Selector", id: "Selector-01", title: [{ text: "s", lang: "zh_CN" }] },
      config: {
        selector: {
          type: "multi",
          options: [{ key: "a", value: { text: "A", lang: "en" } }],
        },
      },
    });
    expect(ok.success).toBe(true);
  });

  test("Formula rejected by write-side union (read-only)", () => {
    const parsed = ControlDefinitionSchema.safeParse({
      property: { control: "Formula", id: "Formula-01", title: [{ text: "f", lang: "zh_CN" }] },
      config: {},
    });
    expect(parsed.success).toBe(false);
  });
});

describe("TemplateControlDefinitionSchema — read-side union (13 variants)", () => {
  test("Vacation with vacation_list read-side config", () => {
    const ok = TemplateControlDefinitionSchema.safeParse({
      property: { control: "Vacation", id: "Vacation-01", title: [{ text: "请假", lang: "zh_CN" }] },
      config: {
        vacation_list: {
          item: [{ id: 1, name: [{ text: "年假", lang: "zh_CN" }] }],
        },
      },
    });
    expect(ok.success).toBe(true);
  });

  test("Formula variant accepted on read side", () => {
    const ok = TemplateControlDefinitionSchema.safeParse({
      property: { control: "Formula", id: "Formula-01", title: [{ text: "公式", lang: "zh_CN" }] },
      config: { formula: {} },
    });
    expect(ok.success).toBe(true);
  });

  test("Selector value is LangText[] (array) on read side", () => {
    const ok = TemplateSelectorConfigSchema.safeParse({
      selector: {
        type: "single",
        options: [{ key: "k", value: [{ text: "A", lang: "zh_CN" }] }],
      },
    });
    expect(ok.success).toBe(true);
  });

  test("Attendance type=1 accepted on read side (legacy)", () => {
    const ok = TemplateAttendanceConfigSchema.safeParse({
      attendance: {
        type: 1,
        date_range: { type: "halfday" },
      },
    });
    expect(ok.success).toBe(true);
  });
});

describe("ApplyControlValueSchema — 15 write variants", () => {
  test("Text", () => {
    expect(ApplyControlValueSchema.safeParse({ text: "hello" }).success).toBe(true);
  });

  test("Selector with key-only options (no value)", () => {
    const ok = ApplyControlValueSchema.safeParse({
      selector: { type: "single", options: [{ key: "k1" }] },
    });
    expect(ok.success).toBe(true);
  });

  test("Vacation attendance type fixed to 1", () => {
    const ok = ApplyControlValueSchema.safeParse({
      vacation: {
        selector: { type: "single", options: [{ key: "1" }] },
        attendance: {
          date_range: {
            type: "halfday",
            new_begin: 1700000000,
            new_end: 1700043200,
            new_duration: 43200,
          },
          type: 1,
        },
      },
    });
    expect(ok.success).toBe(true);
  });

  test("Apply Attendance rejects type=2 (PunchCorrection read-only)", () => {
    const parsed = ApplyControlValueSchema.safeParse({
      attendance: {
        date_range: {
          type: "hour",
          new_begin: 0,
          new_end: 3600,
        },
        type: 2,
      },
    });
    expect(parsed.success).toBe(false);
  });

  test("File caps at 6 attachments", () => {
    const six = { files: Array.from({ length: 6 }, (_, i) => ({ file_id: `m${i}` })) };
    const seven = { files: Array.from({ length: 7 }, (_, i) => ({ file_id: `m${i}` })) };
    expect(ApplyControlValueSchema.safeParse(six).success).toBe(true);
    expect(ApplyControlValueSchema.safeParse(seven).success).toBe(false);
  });
});

describe("ControlInstanceSchema — 18 read variants", () => {
  test("Text", () => {
    expect(
      ControlInstanceSchema.safeParse({
        control: "Text",
        id: "Text-01",
        title: [{ text: "t", lang: "zh_CN" }],
        value: { text: "hi" },
      }).success,
    ).toBe(true);
  });

  test("PunchCorrection (instance-only)", () => {
    expect(
      ControlInstanceSchema.safeParse({
        control: "PunchCorrection",
        id: "PC-01",
        title: [{ text: "补卡", lang: "zh_CN" }],
        value: {
          punch_correction: {
            state: "上班-未打卡",
            time: 1700000000,
            version: 1,
            daymonthyear: 1699948800,
          },
        },
      }).success,
    ).toBe(true);
  });

  test("Attendance read-side allows type=2 (PunchCorrection via attendance)", () => {
    expect(
      ControlInstanceSchema.safeParse({
        control: "Attendance",
        id: "Att-01",
        title: [{ text: "a", lang: "zh_CN" }],
        value: {
          attendance: {
            date_range: {
              type: "hour",
              new_begin: 0,
              new_end: 3600,
              new_duration: 3600,
            },
            type: 2,
          },
        },
      }).success,
    ).toBe(true);
  });

  test("hidden=1 accepted", () => {
    expect(
      ControlInstanceSchema.safeParse({
        control: "Text",
        id: "Text-01",
        title: [{ text: "t", lang: "zh_CN" }],
        hidden: 1,
        value: { text: "x" },
      }).success,
    ).toBe(true);
  });
});

describe("ProcessConfigSchema", () => {
  test("accepts node_list with approver + cc + handler", () => {
    const ok = ProcessConfigSchema.safeParse({
      node_list: [
        { type: 1, apv_rel: 2, userid: ["u1", "u2"] },
        { type: 2, userid: ["u3"] }, // cc has no apv_rel
        { type: 3, apv_rel: 1, userid: ["u4"] },
      ],
    });
    expect(ok.success).toBe(true);
  });
});

describe("SummaryLineSchema", () => {
  test("accepts LangText[] summary_info", () => {
    expect(
      SummaryLineSchema.safeParse({
        summary_info: [{ text: "一句话总结", lang: "zh_CN" }],
      }).success,
    ).toBe(true);
  });
});

describe("ApprovalDetailSchema", () => {
  test("accepts minimum-viable detail (applyer branch)", () => {
    const ok = ApprovalDetailSchema.safeParse({
      sp_no: "SP-1",
      sp_name: "请假",
      sp_status: 1,
      template_id: "tpl-1",
      apply_time: 1700000000,
      applyer: { userid: "u1", partyid: "1" },
      sp_record: [],
      notifyer: [],
      apply_data: { contents: [] },
      comments: [],
    });
    expect(ok.success).toBe(true);
  });

  test("accepts batch_applyer branch (mutually exclusive with applyer)", () => {
    const ok = ApprovalDetailSchema.safeParse({
      sp_no: "SP-2",
      sp_name: "批量",
      sp_status: 2,
      template_id: "tpl-1",
      apply_time: 1700000000,
      batch_applyer: { userid: "u-batch" },
      sp_record: [],
      notifyer: [],
      apply_data: { contents: [] },
      comments: [],
    });
    expect(ok.success).toBe(true);
  });
});

describe("VacationItemSchema", () => {
  test("accepts id + multilingual name", () => {
    expect(
      VacationItemSchema.safeParse({ id: 1, name: [{ text: "年假", lang: "zh_CN" }] }).success,
    ).toBe(true);
  });
});
