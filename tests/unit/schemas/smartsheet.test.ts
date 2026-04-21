import { describe, expect, test } from "bun:test";
import {
  CellAttachmentFileTypeSchema,
  CellUserIdTypeSchema,
  CellValueKeyTypeSchema,
  CellValueSchema,
  ContentRecordOperSchema,
  ContentRuleTypeSchema,
  FieldRangeTypeSchema,
  FieldTypeSchema,
  OtherPrivSchema,
  RecordRangeTypeSchema,
  SheetPrivSchema,
  ViewTypeSchema,
} from "../../../src/schemas/smartsheet";

describe("FieldTypeSchema", () => {
  test("accepts all 25 FIELD_TYPE_* values (spec §4.4 line 4188)", () => {
    const all = [
      "FIELD_TYPE_TEXT",
      "FIELD_TYPE_NUMBER",
      "FIELD_TYPE_CHECKBOX",
      "FIELD_TYPE_DATE_TIME",
      "FIELD_TYPE_IMAGE",
      "FIELD_TYPE_ATTACHMENT",
      "FIELD_TYPE_USER",
      "FIELD_TYPE_URL",
      "FIELD_TYPE_SELECT",
      "FIELD_TYPE_SINGLE_SELECT",
      "FIELD_TYPE_CREATED_USER",
      "FIELD_TYPE_MODIFIED_USER",
      "FIELD_TYPE_CREATED_TIME",
      "FIELD_TYPE_MODIFIED_TIME",
      "FIELD_TYPE_PROGRESS",
      "FIELD_TYPE_PHONE_NUMBER",
      "FIELD_TYPE_EMAIL",
      "FIELD_TYPE_REFERENCE",
      "FIELD_TYPE_LOCATION",
      "FIELD_TYPE_FORMULA",
      "FIELD_TYPE_CURRENCY",
      "FIELD_TYPE_WWGROUP",
      "FIELD_TYPE_AUTONUMBER",
      "FIELD_TYPE_PERCENTAGE",
      "FIELD_TYPE_BARCODE",
    ];
    expect(all).toHaveLength(25);
    for (const t of all) expect(FieldTypeSchema.safeParse(t).success).toBe(true);
  });

  test("rejects unknown field type", () => {
    expect(FieldTypeSchema.safeParse("FIELD_TYPE_MYSTERY").success).toBe(false);
  });
});

describe("ViewTypeSchema", () => {
  test("accepts 5 canonical view types", () => {
    for (const t of [
      "VIEW_TYPE_GRID",
      "VIEW_TYPE_KANBAN",
      "VIEW_TYPE_GALLERY",
      "VIEW_TYPE_GANTT",
      "VIEW_TYPE_CALENDAR",
    ]) {
      expect(ViewTypeSchema.safeParse(t).success).toBe(true);
    }
  });

  test("rejects unknown view", () => {
    expect(ViewTypeSchema.safeParse("VIEW_TYPE_PIVOT").success).toBe(false);
  });
});

describe("CellValueKeyTypeSchema", () => {
  test("accepts TITLE / ID variants", () => {
    expect(CellValueKeyTypeSchema.safeParse("CELL_VALUE_KEY_TYPE_FIELD_TITLE").success).toBe(true);
    expect(CellValueKeyTypeSchema.safeParse("CELL_VALUE_KEY_TYPE_FIELD_ID").success).toBe(true);
  });
});

describe("CellValueSchema — 12 variants", () => {
  test("TEXT: array of CellTextValue", () => {
    expect(
      CellValueSchema.safeParse([{ type: "text", text: "hi" }]).success,
    ).toBe(true);
  });

  test("NUMBER/PROGRESS/CURRENCY/PERCENTAGE: naked number", () => {
    expect(CellValueSchema.safeParse(42).success).toBe(true);
  });

  test("CHECKBOX: naked boolean", () => {
    expect(CellValueSchema.safeParse(true).success).toBe(true);
    expect(CellValueSchema.safeParse(false).success).toBe(true);
  });

  test("DATE_TIME/PHONE_NUMBER/EMAIL/BARCODE: naked string", () => {
    expect(CellValueSchema.safeParse("1730476800000").success).toBe(true);
  });

  test("IMAGE: array of CellImageValue", () => {
    expect(
      CellValueSchema.safeParse([
        { id: "1", title: "a", image_url: "u", width: 100, height: 200 },
      ]).success,
    ).toBe(true);
  });

  test("ATTACHMENT: array of CellAttachmentValue", () => {
    expect(
      CellValueSchema.safeParse([
        {
          name: "f.pdf",
          size: 1024,
          file_ext: "pdf",
          file_id: "id",
          file_url: "u",
          file_type: "Wedrive",
          doc_type: "2",
        },
      ]).success,
    ).toBe(true);
  });

  test("USER: array of CellUserValue with id_type", () => {
    expect(
      CellValueSchema.safeParse([
        { user_id: "u1", id_type: 1 },
      ]).success,
    ).toBe(true);
  });

  test("URL: array of CellUrlValue", () => {
    expect(
      CellValueSchema.safeParse([
        { type: "url", text: "Google", link: "https://google.com" },
      ]).success,
    ).toBe(true);
  });

  test("SELECT/SINGLE_SELECT: array of CellOption", () => {
    expect(CellValueSchema.safeParse([{ id: "opt1" }]).success).toBe(true);
    expect(CellValueSchema.safeParse([{ text: "new option" }]).success).toBe(true);
  });

  test("LOCATION: array of CellLocationValue", () => {
    expect(
      CellValueSchema.safeParse([
        { source_type: 1, id: "loc", latitude: "1.0", longitude: "2.0", title: "X" },
      ]).success,
    ).toBe(true);
  });

  test("REFERENCE: array of string (record IDs)", () => {
    expect(CellValueSchema.safeParse(["rec1", "rec2"]).success).toBe(true);
  });

  test("AUTONUMBER: array of CellAutoNumberValue", () => {
    expect(CellValueSchema.safeParse([{ seq: "1", text: "A-001" }]).success).toBe(true);
  });
});

describe("CellAttachmentFileTypeSchema", () => {
  test("accepts the 9 canonical values", () => {
    for (const t of ["Folder", "Wedrive", "30", "50", "51", "52", "54", "55", "70"]) {
      expect(CellAttachmentFileTypeSchema.safeParse(t).success).toBe(true);
    }
  });

  test("rejects unknown file_type", () => {
    expect(CellAttachmentFileTypeSchema.safeParse("80").success).toBe(false);
  });
});

describe("CellUserIdTypeSchema", () => {
  test("accepts 0..6", () => {
    for (let i = 0; i <= 6; i++) {
      expect(CellUserIdTypeSchema.safeParse(i).success).toBe(true);
    }
  });

  test("rejects 7 and -1", () => {
    expect(CellUserIdTypeSchema.safeParse(7).success).toBe(false);
    expect(CellUserIdTypeSchema.safeParse(-1).success).toBe(false);
  });
});

describe("Content-permission enums", () => {
  test("ContentRuleType 1|2", () => {
    expect(ContentRuleTypeSchema.safeParse(1).success).toBe(true);
    expect(ContentRuleTypeSchema.safeParse(2).success).toBe(true);
    expect(ContentRuleTypeSchema.safeParse(3).success).toBe(false);
  });

  test("SheetPriv 1..4", () => {
    for (let i = 1; i <= 4; i++) expect(SheetPrivSchema.safeParse(i).success).toBe(true);
    expect(SheetPrivSchema.safeParse(5).success).toBe(false);
  });

  test("FieldRangeType 1|2", () => {
    expect(FieldRangeTypeSchema.safeParse(1).success).toBe(true);
    expect(FieldRangeTypeSchema.safeParse(3).success).toBe(false);
  });

  test("RecordRangeType 1|2|3", () => {
    for (const v of [1, 2, 3]) expect(RecordRangeTypeSchema.safeParse(v).success).toBe(true);
    expect(RecordRangeTypeSchema.safeParse(0).success).toBe(false);
  });

  test("ContentRecordOper 1..7", () => {
    for (let i = 1; i <= 7; i++) expect(ContentRecordOperSchema.safeParse(i).success).toBe(true);
    expect(ContentRecordOperSchema.safeParse(8).success).toBe(false);
  });

  test("OtherPriv 1|2", () => {
    expect(OtherPrivSchema.safeParse(1).success).toBe(true);
    expect(OtherPrivSchema.safeParse(2).success).toBe(true);
    expect(OtherPrivSchema.safeParse(3).success).toBe(false);
  });
});
