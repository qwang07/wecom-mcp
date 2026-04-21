import { describe, expect, test } from "bun:test";
import { registerDocContentTools } from "../../../../src/modules/doc/tools/doc-content-tools";
import { WeComApiError } from "../../../../src/errors";
import type { ContentApi } from "../../../../src/modules/doc/api/content";
import type {
  DocGetContentRequest,
  DocGetContentResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubContentApi,
  type ToolView,
} from "../../support/doc-test-helpers";
import fixture from "../../../fixtures/doc/doc_get_content.success.json";

const canonicalResponse = fixture as unknown as DocGetContentResponse;

function registerAndGet(api: ContentApi): ToolView {
  const server = makeServer();
  registerDocContentTools(server, api);
  return getRegisteredTool(server, "doc_get_content");
}
const stubApi = (getContent: ContentApi["getContent"]) => stubContentApi({ getContent });

describe("doc_get_content — U1 success", () => {
  test("returns version + document tree", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "dlc_abc" });
    assertMcpSuccess(res, (data: DocGetContentResponse) => {
      expect(data.version).toBe(42);
      expect(data.document.type).toBe("Document");
      expect(data.document.children).toHaveLength(1);
    });
  });

  test("forwards docid", async () => {
    const calls: DocGetContentRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "xyz" });
    expect(calls[0]?.docid).toBe("xyz");
  });
});

describe("doc_get_content — recursive tree + opaque property passthrough", () => {
  test("nested types (MainStory > Paragraph > Text) preserved", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d" });
    assertMcpSuccess(res, (data: DocGetContentResponse) => {
      const main = data.document.children?.[0];
      expect(main?.type).toBe("MainStory");
      const para = main?.children?.[0];
      expect(para?.type).toBe("Paragraph");
      const text = para?.children?.[0];
      expect(text?.type).toBe("Text");
      expect(text?.text).toBe("Hello World\n");
    });
  });

  test("opaque property subtrees (run_property, table_property, paragraph_property) pass through untouched", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d" });
    assertMcpSuccess(res, (data: DocGetContentResponse) => {
      const para = data.document.children?.[0]?.children?.[0];
      const paraProp = (para?.property as { paragraph_property: { alignment_type: string } })
        ?.paragraph_property;
      expect(paraProp?.alignment_type).toBe("ALIGNMENT_TYPE_CENTER");
      const text = para?.children?.[0];
      const runProp = (text?.property as { run_property: { bold: boolean } })?.run_property;
      expect(runProp?.bold).toBe(true);
    });
  });

  test("Table > TableRow > TableCell structure preserved 4 levels deep", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d" });
    assertMcpSuccess(res, (data: DocGetContentResponse) => {
      const table = data.document.children?.[0]?.children?.[1];
      expect(table?.type).toBe("Table");
      const row = table?.children?.[0];
      expect(row?.type).toBe("TableRow");
      const cell = row?.children?.[0];
      expect(cell?.type).toBe("TableCell");
      expect(cell?.children?.[0]?.type).toBe("Paragraph");
    });
  });
});

describe("doc_get_content — annotations", () => {
  test("registered with readOnlyHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBe(true);
  });
});

describe("doc_get_content — U2/U3 zod input validation", () => {
  test("U2: missing docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({}).success).toBe(false);
  });

  test("U3: empty docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "" }).success).toBe(false);
  });

  test("U3: docid non-string rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: 123 }).success).toBe(false);
  });
});

describe("doc_get_content — E1 forward-compat passthrough", () => {
  test("unknown node type + unknown property sub-tree pass through", async () => {
    const augmented = {
      errcode: 0,
      errmsg: "ok",
      version: 1,
      document: {
        begin: 0,
        end: 10,
        type: "FutureBlock",
        property: { future_property: { foo: "bar" } },
        children: [
          { begin: 0, end: 10, type: "Text", text: "x", future_field: 42 },
        ],
      },
    };
    const { call } = registerAndGet(
      stubApi(async () => augmented as unknown as DocGetContentResponse),
    );
    const res = await call({ docid: "d" });
    assertMcpSuccess(res, (data) => {
      const raw = data as unknown as {
        document: {
          type: string;
          property: Record<string, unknown>;
          children: Array<Record<string, unknown>>;
        };
      };
      expect(raw.document.type).toBe("FutureBlock");
      expect(raw.document.property.future_property).toEqual({ foo: "bar" });
      expect(raw.document.children[0]?.future_field).toBe(42);
    });
  });
});

describe("doc_get_content — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50130, "bad");
      }),
    );
    const res = await call({ docid: "d" });
    assertMcpError(res, 50130);
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7777, "weird");
      }),
    );
    const res = await call({ docid: "d" });
    assertMcpError(res, 7777);
    expect(res.content[0]?.text).toContain("weird");
  });
});
