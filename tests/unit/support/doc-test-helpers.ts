import type { ContentApi } from "../../../src/modules/doc/api/content";
import type { DocPermissionApi } from "../../../src/modules/doc/api/permission";
import type { DocumentApi } from "../../../src/modules/doc/api/document";
import type { FormApi } from "../../../src/modules/doc/api/form";
import type { ImageApi } from "../../../src/modules/doc/api/image";
import type { SmartsheetApi } from "../../../src/modules/doc/api/smartsheet";

const notMocked = async (): Promise<never> => {
  throw new Error("Doc API method not mocked for this test");
};
const unmocked = notMocked as unknown;

export function stubDocumentApi(overrides: Partial<DocumentApi>): DocumentApi {
  return {
    createDoc: unmocked as DocumentApi["createDoc"],
    renameDoc: unmocked as DocumentApi["renameDoc"],
    deleteDoc: unmocked as DocumentApi["deleteDoc"],
    getDocInfo: unmocked as DocumentApi["getDocInfo"],
    shareDoc: unmocked as DocumentApi["shareDoc"],
    ...overrides,
  };
}

export function stubContentApi(overrides: Partial<ContentApi> = {}): ContentApi {
  return {
    getContent: unmocked as ContentApi["getContent"],
    editContent: unmocked as ContentApi["editContent"],
    getSheetProperties: unmocked as ContentApi["getSheetProperties"],
    getSheetRangeData: unmocked as ContentApi["getSheetRangeData"],
    editSheet: unmocked as ContentApi["editSheet"],
    ...overrides,
  };
}

export function stubSmartsheetApi(overrides: Partial<SmartsheetApi> = {}): SmartsheetApi {
  return {
    addSheet: unmocked as SmartsheetApi["addSheet"],
    deleteSheet: unmocked as SmartsheetApi["deleteSheet"],
    updateSheet: unmocked as SmartsheetApi["updateSheet"],
    getSheet: unmocked as SmartsheetApi["getSheet"],
    addView: unmocked as SmartsheetApi["addView"],
    deleteViews: unmocked as SmartsheetApi["deleteViews"],
    updateView: unmocked as SmartsheetApi["updateView"],
    getViews: unmocked as SmartsheetApi["getViews"],
    addFields: unmocked as SmartsheetApi["addFields"],
    deleteFields: unmocked as SmartsheetApi["deleteFields"],
    updateFields: unmocked as SmartsheetApi["updateFields"],
    getFields: unmocked as SmartsheetApi["getFields"],
    addRecords: unmocked as SmartsheetApi["addRecords"],
    deleteRecords: unmocked as SmartsheetApi["deleteRecords"],
    updateRecords: unmocked as SmartsheetApi["updateRecords"],
    getRecords: unmocked as SmartsheetApi["getRecords"],
    addFieldGroup: unmocked as SmartsheetApi["addFieldGroup"],
    deleteFieldGroups: unmocked as SmartsheetApi["deleteFieldGroups"],
    updateFieldGroup: unmocked as SmartsheetApi["updateFieldGroup"],
    getFieldGroups: unmocked as SmartsheetApi["getFieldGroups"],
    contentPrivGet: unmocked as SmartsheetApi["contentPrivGet"],
    contentPrivUpdate: unmocked as SmartsheetApi["contentPrivUpdate"],
    contentPrivCreateRule: unmocked as SmartsheetApi["contentPrivCreateRule"],
    contentPrivUpdateRuleMembers: unmocked as SmartsheetApi["contentPrivUpdateRuleMembers"],
    contentPrivDeleteRule: unmocked as SmartsheetApi["contentPrivDeleteRule"],
    ...overrides,
  };
}

export function stubFormApi(overrides: Partial<FormApi> = {}): FormApi {
  return {
    createForm: unmocked as FormApi["createForm"],
    modifyForm: unmocked as FormApi["modifyForm"],
    getFormInfo: unmocked as FormApi["getFormInfo"],
    getFormStatistic: unmocked as FormApi["getFormStatistic"],
    getFormAnswer: unmocked as FormApi["getFormAnswer"],
    ...overrides,
  };
}

export function stubDocPermissionApi(
  overrides: Partial<DocPermissionApi> = {},
): DocPermissionApi {
  return {
    getPermission: unmocked as DocPermissionApi["getPermission"],
    setJoinRule: unmocked as DocPermissionApi["setJoinRule"],
    setMember: unmocked as DocPermissionApi["setMember"],
    setSecurity: unmocked as DocPermissionApi["setSecurity"],
    ...overrides,
  };
}

export function stubImageApi(overrides: Partial<ImageApi> = {}): ImageApi {
  return {
    uploadImage: unmocked as ImageApi["uploadImage"],
    ...overrides,
  };
}

export {
  getRegisteredTool,
  makeServer,
  type ToolView,
} from "./drive-test-helpers";
