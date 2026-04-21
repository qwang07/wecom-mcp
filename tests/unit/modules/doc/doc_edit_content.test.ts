import { describe, expect, test } from "bun:test";
import { registerDocContentTools } from "../../../../src/modules/doc/tools/doc-content-tools";
import { WeComApiError } from "../../../../src/errors";
import type { ContentApi } from "../../../../src/modules/doc/api/content";
import type {
  DocEditContentRequest,
  DocEditContentResponse,
} from "../../../../src/modules/doc/api/types";
import type { UpdateRequest } from "../../../../src/schemas/doc";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubContentApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const canonicalResponse: DocEditContentResponse = { errcode: 0, errmsg: "ok" };

function registerAndGet(api: ContentApi): ToolView {
  const server = makeServer();
  registerDocContentTools(server, api);
  return getRegisteredTool(server, "doc_edit_content");
}
const stubApi = (editContent: ContentApi["editContent"]) => stubContentApi({ editContent });

const insertText = (text: string, index: number): UpdateRequest => ({
  insert_text: { text, location: { index } },
});
const replaceText = (text: string, start: number, length: number): UpdateRequest => ({
  replace_text: { text, ranges: [{ start_index: start, length }] },
});
const goodRequest = (
  overrides: Partial<DocEditContentRequest> = {},
): DocEditContentRequest => ({
  docid: "dlc_abc",
  requests: [insertText("hello", 0)],
  ...overrides,
});

describe("doc_edit_content — U1 success", () => {
  test("valid request returns success", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call(goodRequest());
    assertMcpSuccess(res, (data: DocEditContentResponse) => expect(data.errcode).toBe(0));
  });

  test("forwards docid + version + requests", async () => {
    const calls: DocEditContentRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call(goodRequest({ version: 42, requests: [insertText("x", 5)] }));
    expect(calls[0]?.docid).toBe("dlc_abc");
    expect(calls[0]?.version).toBe(42);
    expect(calls[0]?.requests).toHaveLength(1);
  });
});

describe("doc_edit_content — no annotation (write, atomic)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_edit_content — U2/U3 zod validation", () => {
  test("U2: missing docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const { docid: _, ...rest } = goodRequest();
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U2: missing requests rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const { requests: _, ...rest } = goodRequest();
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U3: empty requests array rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse(goodRequest({ requests: [] })).success).toBe(false);
  });
});

describe("doc_edit_content — batch cap of 30", () => {
  test("30 requests accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const reqs = Array.from({ length: 30 }, (_, i) => insertText(`r${i}`, i));
    expect(inputSchema.safeParse(goodRequest({ requests: reqs })).success).toBe(true);
  });

  test("31 requests rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const reqs = Array.from({ length: 31 }, (_, i) => insertText(`r${i}`, i));
    expect(inputSchema.safeParse(goodRequest({ requests: reqs })).success).toBe(false);
  });
});

describe("doc_edit_content — UpdateRequest oneof (8 variants)", () => {
  test("replace_text variant accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(goodRequest({ requests: [replaceText("new", 0, 3)] })).success,
    ).toBe(true);
  });

  test("insert_text / delete_content / insert_paragraph / insert_page_break variants accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const variants: UpdateRequest[] = [
      { insert_text: { text: "x", location: { index: 0 } } },
      { delete_content: { range: { start_index: 0, length: 3 } } },
      { insert_paragraph: { location: { index: 0 } } },
      { insert_page_break: { location: { index: 0 } } },
    ];
    for (const v of variants) {
      expect(inputSchema.safeParse(goodRequest({ requests: [v] })).success).toBe(true);
    }
  });

  test("insert_image with optional width/height accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          requests: [
            {
              insert_image: {
                image_id: "img-1",
                location: { index: 0 },
                width: 800,
                height: 600,
              },
            },
          ],
        }),
      ).success,
    ).toBe(true);
  });

  test("insert_table accepted within limits", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          requests: [
            { insert_table: { rows: 10, cols: 5, location: { index: 0 } } },
          ],
        }),
      ).success,
    ).toBe(true);
  });

  test("update_text_property with bold + color + background_color accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          requests: [
            {
              update_text_property: {
                text_property: { bold: true, color: "FF0000", background_color: "00FF00" },
                ranges: [{ start_index: 0, length: 5 }],
              },
            },
          ],
        }),
      ).success,
    ).toBe(true);
  });

  test("empty object {} (no operation field) rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(goodRequest({ requests: [{} as UpdateRequest] })).success,
    ).toBe(false);
  });

  test("object with TWO operation fields rejected (strict mode)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const twoFields = {
      insert_text: { text: "a", location: { index: 0 } },
      insert_paragraph: { location: { index: 0 } },
    } as UpdateRequest;
    expect(inputSchema.safeParse(goodRequest({ requests: [twoFields] })).success).toBe(false);
  });

  test("unknown operation field rejected (strict)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const unknown = { insert_emoji: { location: { index: 0 } } } as unknown as UpdateRequest;
    expect(inputSchema.safeParse(goodRequest({ requests: [unknown] })).success).toBe(false);
  });
});

describe("doc_edit_content — ranges max 10 (ReplaceText / UpdateTextProperty)", () => {
  test("ReplaceText with 10 ranges accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const ranges = Array.from({ length: 10 }, (_, i) => ({ start_index: i, length: 1 }));
    expect(
      inputSchema.safeParse(
        goodRequest({ requests: [{ replace_text: { text: "new", ranges } }] }),
      ).success,
    ).toBe(true);
  });

  test("ReplaceText with 11 ranges rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const ranges = Array.from({ length: 11 }, (_, i) => ({ start_index: i, length: 1 }));
    expect(
      inputSchema.safeParse(
        goodRequest({ requests: [{ replace_text: { text: "new", ranges } }] }),
      ).success,
    ).toBe(false);
  });

  test("UpdateTextProperty with 11 ranges rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const ranges = Array.from({ length: 11 }, (_, i) => ({ start_index: i, length: 1 }));
    expect(
      inputSchema.safeParse(
        goodRequest({
          requests: [
            {
              update_text_property: {
                text_property: { bold: true },
                ranges,
              },
            },
          ],
        }),
      ).success,
    ).toBe(false);
  });

  test("ReplaceText with 0 ranges rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({ requests: [{ replace_text: { text: "x", ranges: [] } }] }),
      ).success,
    ).toBe(false);
  });
});

describe("doc_edit_content — InsertTable row*col limit", () => {
  test("rows=100 cols=10 accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          requests: [
            { insert_table: { rows: 100, cols: 10, location: { index: 0 } } },
          ],
        }),
      ).success,
    ).toBe(true);
  });

  test("rows=101 rejected (rows cap 100)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          requests: [
            { insert_table: { rows: 101, cols: 1, location: { index: 0 } } },
          ],
        }),
      ).success,
    ).toBe(false);
  });

  test("cols=61 rejected (cols cap 60)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          requests: [
            { insert_table: { rows: 1, cols: 61, location: { index: 0 } } },
          ],
        }),
      ).success,
    ).toBe(false);
  });

  test("rows*cols > 1000 rejected (e.g. 100*11=1100)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          requests: [
            { insert_table: { rows: 100, cols: 11, location: { index: 0 } } },
          ],
        }),
      ).success,
    ).toBe(false);
  });

  test("rows*cols = 1000 accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          requests: [
            { insert_table: { rows: 20, cols: 50, location: { index: 0 } } },
          ],
        }),
      ).success,
    ).toBe(true);
  });
});

describe("doc_edit_content — color hex RRGGBB validation", () => {
  test("color with # prefix rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          requests: [
            {
              update_text_property: {
                text_property: { color: "#FF0000" },
                ranges: [{ start_index: 0, length: 1 }],
              },
            },
          ],
        }),
      ).success,
    ).toBe(false);
  });

  test("color with 3-char hex rejected (must be 6-char)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse(
        goodRequest({
          requests: [
            {
              update_text_property: {
                text_property: { color: "F00" },
                ranges: [{ start_index: 0, length: 1 }],
              },
            },
          ],
        }),
      ).success,
    ).toBe(false);
  });

  test("background_color uppercase and lowercase hex both accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    for (const c of ["FFFFFF", "000000", "aaBBcc"]) {
      expect(
        inputSchema.safeParse(
          goodRequest({
            requests: [
              {
                update_text_property: {
                  text_property: { background_color: c },
                  ranges: [{ start_index: 0, length: 1 }],
                },
              },
            ],
          }),
        ).success,
      ).toBe(true);
    }
  });
});

describe("doc_edit_content — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50140, "bad");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 50140);
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(8765, "version drift");
      }),
    );
    const res = await call(goodRequest());
    assertMcpError(res, 8765);
    expect(res.content[0]?.text).toContain("version drift");
  });
});
