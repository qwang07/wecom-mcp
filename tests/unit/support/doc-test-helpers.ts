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

// T-H.2/T-H.3 Doc cache stubs
import type {
  DocumentCache,
  DocumentCacheEntry,
  FormCache,
  FormCacheEntry,
} from "../../../src/modules/doc/cache";

export interface StubFormCache extends FormCache {
  callLog: Array<
    | { method: "recordCreate"; formid: string; form_title: string }
    | { method: "recordUpdate"; formid: string; form_title: string }
    | { method: "recordFetch"; formid: string; form_title?: string; snapshot: unknown }
    | { method: "evict"; formid: string; existed: boolean }
  >;
}

export function stubFormCache(
  initial: Record<string, FormCacheEntry> = {},
): StubFormCache {
  const store: Record<string, FormCacheEntry> = { ...initial };
  const callLog: StubFormCache["callLog"] = [];
  return {
    callLog,
    async list() {
      return Object.values(store);
    },
    async get(formid) {
      return store[formid];
    },
    async recordCreate({ formid, form_title }) {
      callLog.push({ method: "recordCreate", formid, form_title });
      const existing = store[formid];
      store[formid] = {
        ...existing,
        formid,
        form_title,
        created_at: existing?.created_at ?? Date.now(),
      };
    },
    async recordUpdate({ formid, form_title }) {
      callLog.push({ method: "recordUpdate", formid, form_title });
      const existing = store[formid];
      store[formid] = { ...existing, formid, form_title };
    },
    async recordFetch({ formid, form_title, snapshot }) {
      callLog.push({ method: "recordFetch", formid, form_title, snapshot });
      const existing = store[formid];
      store[formid] = {
        ...existing,
        formid,
        ...(form_title !== undefined && { form_title }),
        snapshot,
        last_fetched_at: Date.now(),
      };
    },
    async evict(formid) {
      const existed = formid in store;
      callLog.push({ method: "evict", formid, existed });
      if (existed) delete store[formid];
      return existed;
    },
  };
}

export function throwingFormCache(errMsg = "disk full"): FormCache {
  const fail = async (): Promise<void> => {
    throw new Error(errMsg);
  };
  return {
    async list() {
      return [];
    },
    async get() {
      return undefined;
    },
    recordCreate: fail,
    recordUpdate: fail,
    recordFetch: fail,
    async evict() {
      throw new Error(errMsg);
    },
  };
}

// T-H.3 DocumentCache stubs

export interface StubDocumentCache extends DocumentCache {
  callLog: Array<
    | {
        method: "recordCreate";
        docid: string;
        doc_name: string;
        doc_type: number;
      }
    | { method: "recordUpdate"; docid: string; doc_name: string }
    | {
        method: "recordFetch";
        docid: string;
        doc_name?: string;
        doc_type?: number;
        snapshot: unknown;
      }
    | { method: "evict"; docid: string; existed: boolean }
  >;
}

export function stubDocumentCache(
  initial: Record<string, DocumentCacheEntry> = {},
): StubDocumentCache {
  const store: Record<string, DocumentCacheEntry> = { ...initial };
  const callLog: StubDocumentCache["callLog"] = [];
  return {
    callLog,
    async list() {
      return Object.values(store);
    },
    async get(docid) {
      return store[docid];
    },
    async recordCreate({ docid, doc_name, doc_type }) {
      callLog.push({ method: "recordCreate", docid, doc_name, doc_type });
      const existing = store[docid];
      store[docid] = {
        ...existing,
        docid,
        doc_name,
        doc_type,
        created_at: existing?.created_at ?? Date.now(),
      };
    },
    async recordUpdate({ docid, doc_name }) {
      callLog.push({ method: "recordUpdate", docid, doc_name });
      const existing = store[docid];
      store[docid] = { ...existing, docid, doc_name };
    },
    async recordFetch({ docid, doc_name, doc_type, snapshot }) {
      callLog.push({ method: "recordFetch", docid, doc_name, doc_type, snapshot });
      const existing = store[docid];
      store[docid] = {
        ...existing,
        docid,
        ...(doc_name !== undefined && { doc_name }),
        ...(doc_type !== undefined && { doc_type }),
        snapshot,
        last_fetched_at: Date.now(),
      };
    },
    async evict(docid) {
      const existed = docid in store;
      callLog.push({ method: "evict", docid, existed });
      if (existed) delete store[docid];
      return existed;
    },
  };
}

export function throwingDocumentCache(errMsg = "disk full"): DocumentCache {
  const fail = async (): Promise<void> => {
    throw new Error(errMsg);
  };
  return {
    async list() {
      return [];
    },
    async get() {
      return undefined;
    },
    recordCreate: fail,
    recordUpdate: fail,
    recordFetch: fail,
    async evict() {
      throw new Error(errMsg);
    },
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
