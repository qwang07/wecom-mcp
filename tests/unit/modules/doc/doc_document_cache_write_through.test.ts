import { describe, expect, test } from "bun:test";
import { registerDocManagementTools } from "../../../../src/modules/doc/tools/doc-management-tools";
import { WeComApiError } from "../../../../src/errors";
import type { DocumentApi } from "../../../../src/modules/doc/api/document";
import type {
  DocCreateResponse,
  DocDeleteResponse,
  DocGetInfoResponse,
  DocRenameResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubDocumentApi,
  stubDocumentCache,
  stubFormCache,
  throwingDocumentCache,
} from "../../support/doc-test-helpers";

const createRes: DocCreateResponse = {
  errcode: 0,
  errmsg: "ok",
  docid: "d_123",
  url: "https://wecom.example/d_123",
};

const renameRes: DocRenameResponse = { errcode: 0, errmsg: "ok" };
const deleteRes: DocDeleteResponse = { errcode: 0, errmsg: "ok" };

const getInfoRes: DocGetInfoResponse = {
  errcode: 0,
  errmsg: "ok",
  doc_base_info: {
    docid: "d_123",
    doc_name: "Project Plan",
    doc_type: 3,
    create_time: 1700000000,
    modify_time: 1700001000,
  },
};

describe("doc_create — T-H.3 cache write-through", () => {
  test("recordCreate called with docid + doc_name + doc_type", async () => {
    const docCache = stubDocumentCache();
    const server = makeServer();
    registerDocManagementTools(
      server,
      stubDocumentApi({ createDoc: async () => createRes }),
      docCache,
      stubFormCache(),
    );
    await getRegisteredTool(server, "doc_create").call({
      doc_type: 3,
      doc_name: "Project Plan",
    });
    expect(docCache.callLog).toEqual([
      {
        method: "recordCreate",
        docid: "d_123",
        doc_name: "Project Plan",
        doc_type: 3,
      },
    ]);
  });

  test("cache-write failure does NOT fail tool (I2 pattern)", async () => {
    const origErr = console.error;
    console.error = () => {};
    try {
      const server = makeServer();
      registerDocManagementTools(
        server,
        stubDocumentApi({ createDoc: async () => createRes }),
        throwingDocumentCache("ENOSPC"),
        stubFormCache(),
      );
      const res = await getRegisteredTool(server, "doc_create").call({
        doc_type: 10,
        doc_name: "X",
      });
      assertMcpSuccess(res, (data: DocCreateResponse) => {
        expect(data.docid).toBe("d_123");
      });
    } finally {
      console.error = origErr;
    }
  });
});

describe("doc_rename — T-H.3 dual-cache routing", () => {
  test("rename by docid → documentCache.recordUpdate (form cache untouched)", async () => {
    const docCache = stubDocumentCache();
    const formCache = stubFormCache();
    const server = makeServer();
    registerDocManagementTools(
      server,
      stubDocumentApi({ renameDoc: async () => renameRes }),
      docCache,
      formCache,
    );
    await getRegisteredTool(server, "doc_rename").call({
      docid: "d_123",
      new_name: "New Name",
    });
    expect(docCache.callLog).toEqual([
      { method: "recordUpdate", docid: "d_123", doc_name: "New Name" },
    ]);
    expect(formCache.callLog).toEqual([]);
  });

  test("rename by formid → formCache.recordUpdate (doc cache untouched)", async () => {
    const docCache = stubDocumentCache();
    const formCache = stubFormCache();
    const server = makeServer();
    registerDocManagementTools(
      server,
      stubDocumentApi({ renameDoc: async () => renameRes }),
      docCache,
      formCache,
    );
    await getRegisteredTool(server, "doc_rename").call({
      formid: "f_abc",
      new_name: "New Title",
    });
    expect(formCache.callLog).toEqual([
      { method: "recordUpdate", formid: "f_abc", form_title: "New Title" },
    ]);
    expect(docCache.callLog).toEqual([]);
  });
});

describe("doc_delete — T-H.3 dual-cache auto-evict", () => {
  test("delete by docid → documentCache.evict (form cache untouched)", async () => {
    const docCache = stubDocumentCache({
      d_123: { docid: "d_123", doc_name: "Plan" },
    });
    const formCache = stubFormCache();
    const server = makeServer();
    registerDocManagementTools(
      server,
      stubDocumentApi({ deleteDoc: async () => deleteRes }),
      docCache,
      formCache,
    );
    await getRegisteredTool(server, "doc_delete").call({ docid: "d_123" });
    const evict = docCache.callLog.find((c) => c.method === "evict");
    expect(evict).toEqual({
      method: "evict",
      docid: "d_123",
      existed: true,
    });
    expect(await docCache.get("d_123")).toBeUndefined();
    expect(formCache.callLog).toEqual([]);
  });

  test("delete by formid → formCache.evict (doc cache untouched)", async () => {
    const docCache = stubDocumentCache();
    const formCache = stubFormCache({
      f_abc: { formid: "f_abc", form_title: "Survey" },
    });
    const server = makeServer();
    registerDocManagementTools(
      server,
      stubDocumentApi({ deleteDoc: async () => deleteRes }),
      docCache,
      formCache,
    );
    await getRegisteredTool(server, "doc_delete").call({ formid: "f_abc" });
    expect(await formCache.get("f_abc")).toBeUndefined();
    expect(docCache.callLog).toEqual([]);
  });

  test("delete failure → cache is NOT touched", async () => {
    const docCache = stubDocumentCache({
      d_123: { docid: "d_123" },
    });
    const server = makeServer();
    registerDocManagementTools(
      server,
      stubDocumentApi({
        deleteDoc: async () => {
          throw new WeComApiError(500, "nope");
        },
      }),
      docCache,
      stubFormCache(),
    );
    await getRegisteredTool(server, "doc_delete").call({ docid: "d_123" });
    expect(docCache.callLog.filter((c) => c.method === "evict")).toEqual([]);
    expect(await docCache.get("d_123")).toBeDefined();
  });
});

describe("doc_get_info — T-H.3 cache write-through", () => {
  test("recordFetch called with docid + doc_name + doc_type from response", async () => {
    const docCache = stubDocumentCache();
    const server = makeServer();
    registerDocManagementTools(
      server,
      stubDocumentApi({ getDocInfo: async () => getInfoRes }),
      docCache,
      stubFormCache(),
    );
    await getRegisteredTool(server, "doc_get_info").call({ docid: "d_123" });
    const rec = docCache.callLog.find((c) => c.method === "recordFetch");
    expect(rec).toMatchObject({
      method: "recordFetch",
      docid: "d_123",
      doc_name: "Project Plan",
      doc_type: 3,
    });
    expect((rec as { snapshot: unknown }).snapshot).toBe(getInfoRes);
  });
});

describe("doc_evict_document_cache — T-H.3 manual tool", () => {
  test("registered with destructiveHint: true, no readOnlyHint", () => {
    const server = makeServer();
    registerDocManagementTools(
      server,
      stubDocumentApi({}),
      stubDocumentCache(),
      stubFormCache(),
    );
    const { annotations } = getRegisteredTool(server, "doc_evict_document_cache");
    expect(annotations?.destructiveHint).toBe(true);
    expect(annotations?.readOnlyHint).toBeUndefined();
  });

  test("returns {existed: true} when docid cached + evicts", async () => {
    const docCache = stubDocumentCache({
      d_123: { docid: "d_123", doc_name: "Plan" },
    });
    const server = makeServer();
    registerDocManagementTools(
      server,
      stubDocumentApi({}),
      docCache,
      stubFormCache(),
    );
    const res = await getRegisteredTool(server, "doc_evict_document_cache").call({
      docid: "d_123",
    });
    assertMcpSuccess(res, (data: { existed: boolean }) => {
      expect(data.existed).toBe(true);
    });
    expect(await docCache.get("d_123")).toBeUndefined();
  });

  test("returns {existed: false} for unknown docid (idempotent)", async () => {
    const server = makeServer();
    registerDocManagementTools(
      server,
      stubDocumentApi({}),
      stubDocumentCache(),
      stubFormCache(),
    );
    const res = await getRegisteredTool(server, "doc_evict_document_cache").call({
      docid: "never",
    });
    assertMcpSuccess(res, (data: { existed: boolean }) => {
      expect(data.existed).toBe(false);
    });
  });

  test("does NOT call any Document API", async () => {
    let apiCalls = 0;
    const api = stubDocumentApi({
      createDoc: async () => {
        apiCalls++;
        throw new Error("should not be reached");
      },
      deleteDoc: async () => {
        apiCalls++;
        throw new Error("should not be reached");
      },
    });
    const server = makeServer();
    registerDocManagementTools(
      server,
      api,
      stubDocumentCache({ x: { docid: "x" } }),
      stubFormCache(),
    );
    await getRegisteredTool(server, "doc_evict_document_cache").call({
      docid: "x",
    });
    expect(apiCalls).toBe(0);
  });

  test("U2/U3 zod: missing docid rejected", () => {
    const server = makeServer();
    registerDocManagementTools(
      server,
      stubDocumentApi({}),
      stubDocumentCache(),
      stubFormCache(),
    );
    const { inputSchema } = getRegisteredTool(server, "doc_evict_document_cache");
    expect(inputSchema.safeParse({}).success).toBe(false);
    expect(inputSchema.safeParse({ docid: "" }).success).toBe(false);
  });
});
