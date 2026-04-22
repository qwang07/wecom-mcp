import { describe, expect, test } from "bun:test";
import { registerImageTools } from "../../../../src/modules/doc/tools/image-tools";
import { WeComApiError } from "../../../../src/errors";
import type { ImageApi } from "../../../../src/modules/doc/api/image";
import type {
  DocUploadImageRequest,
  DocUploadImageResponse,
} from "../../../../src/modules/doc/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubImageApi,
  type ToolView,
} from "../../support/doc-test-helpers";

const canonicalResponse: DocUploadImageResponse = {
  errcode: 0,
  errmsg: "ok",
  url: "https://wework.qpic.cn/wwpic/...",
  height: 234,
  width: 567,
  size: 81259,
};

// 1×1 transparent PNG, base64-encoded (no data URI prefix)
const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==";

function registerAndGet(api: ImageApi): ToolView {
  const server = makeServer();
  registerImageTools(server, api);
  return getRegisteredTool(server, "doc_upload_image");
}
const stubApi = (uploadImage: ImageApi["uploadImage"]) =>
  stubImageApi({ uploadImage });

describe("doc_upload_image — U1 success", () => {
  test("returns url + numeric height/width/size (not strings)", async () => {
    const { call } = registerAndGet(stubApi(async () => canonicalResponse));
    const res = await call({ docid: "d1", base64_content: TINY_PNG_B64 });
    assertMcpSuccess(res, (data: DocUploadImageResponse) => {
      expect(data.url).toMatch(/^https:\/\//);
      expect(typeof data.height).toBe("number");
      expect(typeof data.width).toBe("number");
      expect(typeof data.size).toBe("number");
      expect(data.height).toBe(234);
      expect(data.width).toBe(567);
      expect(data.size).toBe(81259);
    });
  });

  test("forwards docid + base64_content verbatim", async () => {
    const calls: DocUploadImageRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return canonicalResponse;
      }),
    );
    await call({ docid: "d-xyz", base64_content: TINY_PNG_B64 });
    expect(calls[0]?.docid).toBe("d-xyz");
    expect(calls[0]?.base64_content).toBe(TINY_PNG_B64);
  });
});

describe("doc_upload_image — no annotation (write)", () => {
  test("no readOnlyHint / destructiveHint", () => {
    const { annotations } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(annotations?.readOnlyHint).toBeUndefined();
    expect(annotations?.destructiveHint).toBeUndefined();
  });
});

describe("doc_upload_image — U2/U3 zod validation", () => {
  test("U2: missing docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ base64_content: TINY_PNG_B64 }).success,
    ).toBe(false);
  });

  test("U2: missing base64_content rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(inputSchema.safeParse({ docid: "d" }).success).toBe(false);
  });

  test("U3: empty docid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ docid: "", base64_content: TINY_PNG_B64 })
        .success,
    ).toBe(false);
  });

  test("U3: empty base64_content rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    expect(
      inputSchema.safeParse({ docid: "d", base64_content: "" }).success,
    ).toBe(false);
  });

  test("U3: data-URI-prefixed base64 rejected (must be bare base64)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => canonicalResponse));
    const dataUri = `data:image/png;base64,${TINY_PNG_B64}`;
    expect(
      inputSchema.safeParse({ docid: "d", base64_content: dataUri }).success,
    ).toBe(false);
  });
});

describe("doc_upload_image — U4/U7 error handling", () => {
  test("U4: non-zero errcode surfaces", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50451, "image too large");
      }),
    );
    const res = await call({ docid: "d", base64_content: TINY_PNG_B64 });
    assertMcpError(res, 50451);
  });

  test("U7: unknown errcode raw fallback", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(7746, "odd");
      }),
    );
    const res = await call({ docid: "d", base64_content: TINY_PNG_B64 });
    assertMcpError(res, 7746);
    expect(res.content[0]?.text).toContain("odd");
  });
});
