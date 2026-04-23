import { describe, expect, test } from "bun:test";
import { registerFormTools } from "../../../../src/modules/doc/tools/form-tools";
import { WeComApiError } from "../../../../src/errors";
import type { FormApi } from "../../../../src/modules/doc/api/form";
import type {
  DocCreateFormResponse,
  DocGetFormInfoResponse,
  DocModifyFormResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubFormApi,
  stubFormCache,
  throwingFormCache,
} from "../../support/doc-test-helpers";

const createRes: DocCreateFormResponse = {
  errcode: 0,
  errmsg: "ok",
  formid: "f_xyz",
};

const modifyRes: DocModifyFormResponse = { errcode: 0, errmsg: "ok" };

const getInfoRes: DocGetFormInfoResponse = {
  errcode: 0,
  errmsg: "ok",
  form_info: {
    formid: "f_xyz",
    form_title: "Leave Request",
    form_question: { items: [] },
  },
} as unknown as DocGetFormInfoResponse;

describe("doc_create_form — T-H.2 cache write-through", () => {
  test("recordCreate called with returned formid + extracted form_title", async () => {
    const cache = stubFormCache();
    const server = makeServer();
    registerFormTools(
      server,
      stubFormApi({ createForm: async () => createRes }),
      cache,
    );
    await getRegisteredTool(server, "doc_create_form").call({
      form_info: { form_title: "Leave Request", form_question: { items: [] } },
    });
    const rec = cache.callLog.find((c) => c.method === "recordCreate");
    expect(rec).toEqual({
      method: "recordCreate",
      formid: "f_xyz",
      form_title: "Leave Request",
    });
  });

  test("on API error, cache is NOT written", async () => {
    const cache = stubFormCache();
    const server = makeServer();
    registerFormTools(
      server,
      stubFormApi({
        createForm: async () => {
          throw new WeComApiError(500, "nope");
        },
      }),
      cache,
    );
    await getRegisteredTool(server, "doc_create_form").call({
      form_info: { form_title: "x", form_question: { items: [] } },
    });
    expect(cache.callLog).toEqual([]);
  });

  test("cache-write failure does NOT fail tool handler (I2 pattern)", async () => {
    const origErr = console.error;
    console.error = () => {};
    try {
      const server = makeServer();
      registerFormTools(
        server,
        stubFormApi({ createForm: async () => createRes }),
        throwingFormCache("ENOSPC"),
      );
      const res = await getRegisteredTool(server, "doc_create_form").call({
        form_info: { form_title: "x", form_question: { items: [] } },
      });
      assertMcpSuccess(res, (data: DocCreateFormResponse) => {
        expect(data.formid).toBe("f_xyz");
      });
    } finally {
      console.error = origErr;
    }
  });

  test("form_title missing in payload → cached as empty string, not failure", async () => {
    const cache = stubFormCache();
    const server = makeServer();
    registerFormTools(
      server,
      stubFormApi({ createForm: async () => createRes }),
      cache,
    );
    await getRegisteredTool(server, "doc_create_form").call({
      form_info: { form_question: { items: [] } }, // no form_title
    });
    const rec = cache.callLog.find((c) => c.method === "recordCreate");
    expect(rec).toEqual({
      method: "recordCreate",
      formid: "f_xyz",
      form_title: "",
    });
  });
});

describe("doc_modify_form — T-H.2 cache write-through", () => {
  test("oper=1 with new form_title → recordUpdate", async () => {
    const cache = stubFormCache();
    const server = makeServer();
    registerFormTools(
      server,
      stubFormApi({ modifyForm: async () => modifyRes }),
      cache,
    );
    await getRegisteredTool(server, "doc_modify_form").call({
      oper: 1,
      formid: "f_xyz",
      form_info: { form_title: "Leave Request v2" },
    });
    expect(cache.callLog).toEqual([
      {
        method: "recordUpdate",
        formid: "f_xyz",
        form_title: "Leave Request v2",
      },
    ]);
  });

  test("oper=1 without form_title → no cache write", async () => {
    const cache = stubFormCache();
    const server = makeServer();
    registerFormTools(
      server,
      stubFormApi({ modifyForm: async () => modifyRes }),
      cache,
    );
    await getRegisteredTool(server, "doc_modify_form").call({
      oper: 1,
      formid: "f_xyz",
      form_info: { form_desc: "just changed the desc" },
    });
    expect(cache.callLog).toEqual([]);
  });

  test("oper=2 (settings) → never writes cache", async () => {
    const cache = stubFormCache();
    const server = makeServer();
    registerFormTools(
      server,
      stubFormApi({ modifyForm: async () => modifyRes }),
      cache,
    );
    await getRegisteredTool(server, "doc_modify_form").call({
      oper: 2,
      formid: "f_xyz",
      form_info: { form_setting: { fill_out_auth: 1 } },
    });
    expect(cache.callLog).toEqual([]);
  });
});

describe("doc_get_form_info — T-H.2 cache write-through", () => {
  test("recordFetch called with title extracted from response", async () => {
    const cache = stubFormCache();
    const server = makeServer();
    registerFormTools(
      server,
      stubFormApi({ getFormInfo: async () => getInfoRes }),
      cache,
    );
    await getRegisteredTool(server, "doc_get_form_info").call({
      formid: "f_xyz",
    });
    const rec = cache.callLog.find((c) => c.method === "recordFetch");
    expect(rec).toMatchObject({
      method: "recordFetch",
      formid: "f_xyz",
      form_title: "Leave Request",
    });
    expect((rec as { snapshot: unknown }).snapshot).toBe(getInfoRes);
  });
});

describe("doc_evict_form_cache — T-H.2 manual tool", () => {
  test("registered with destructiveHint: true, no readOnlyHint", () => {
    const server = makeServer();
    registerFormTools(server, stubFormApi({}), stubFormCache());
    const { annotations } = getRegisteredTool(server, "doc_evict_form_cache");
    expect(annotations?.destructiveHint).toBe(true);
    expect(annotations?.readOnlyHint).toBeUndefined();
  });

  test("returns {existed: true} when form in cache + evicts", async () => {
    const cache = stubFormCache({
      f_xyz: { formid: "f_xyz", form_title: "Leave" },
    });
    const server = makeServer();
    registerFormTools(server, stubFormApi({}), cache);
    const res = await getRegisteredTool(server, "doc_evict_form_cache").call({
      formid: "f_xyz",
    });
    assertMcpSuccess(res, (data: { existed: boolean }) => {
      expect(data.existed).toBe(true);
    });
    expect(await cache.get("f_xyz")).toBeUndefined();
  });

  test("returns {existed: false} for unknown id (idempotent)", async () => {
    const server = makeServer();
    registerFormTools(server, stubFormApi({}), stubFormCache());
    const res = await getRegisteredTool(server, "doc_evict_form_cache").call({
      formid: "unknown",
    });
    assertMcpSuccess(res, (data: { existed: boolean }) => {
      expect(data.existed).toBe(false);
    });
  });

  test("does NOT call any Form API", async () => {
    let apiCalls = 0;
    const api = stubFormApi({
      createForm: async () => {
        apiCalls++;
        throw new Error("should not be reached");
      },
      getFormInfo: async () => {
        apiCalls++;
        throw new Error("should not be reached");
      },
    });
    const server = makeServer();
    registerFormTools(server, api, stubFormCache({ x: { formid: "x" } }));
    await getRegisteredTool(server, "doc_evict_form_cache").call({
      formid: "x",
    });
    expect(apiCalls).toBe(0);
  });

  test("U2/U3 zod: missing formid rejected", () => {
    const server = makeServer();
    registerFormTools(server, stubFormApi({}), stubFormCache());
    const { inputSchema } = getRegisteredTool(server, "doc_evict_form_cache");
    expect(inputSchema.safeParse({}).success).toBe(false);
    expect(inputSchema.safeParse({ formid: "" }).success).toBe(false);
  });
});
