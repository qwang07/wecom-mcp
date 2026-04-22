import { describe, test, expect } from "bun:test";
import { registerFileTools } from "../../../../src/modules/drive/tools/file-tools";
import { WeComApiError } from "../../../../src/errors";
import type { FileApi } from "../../../../src/modules/drive/api/file";
import type { FileUploadResponse, FileUploadRequest} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubFileApi,
  type ToolView,
} from "../../support/drive-test-helpers";

function registerAndGet(api: FileApi): ToolView {
  const server = makeServer();
  registerFileTools(server, api);
  return getRegisteredTool(server, "drive_upload_file");
}
const stubApi = (upload: FileApi["upload"]) => stubFileApi({ upload });

const ok: FileUploadResponse = { errcode: 0, errmsg: "ok", fileid: "f-up" };

const rawB64 = "aGVsbG8td29ybGQ="; // "hello-world"
const validArgs = {
  spaceid: "s1",
  fatherid: "s1",
  file_name: "hello.txt",
  file_base64_content: rawB64,
};

describe("drive_upload_file — U1 success", () => {
  test("valid input forwards fields and returns fileid", async () => {
    const calls: FileUploadRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call(validArgs);
    assertMcpSuccess(res, (data: FileUploadResponse) => {
      expect(data.fileid).toBe("f-up");
    });
    expect(calls[0]).toEqual(validArgs);
  });
});

describe("drive_upload_file — U2/U3 zod input validation", () => {
  test("U2: missing spaceid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const { spaceid: _, ...rest } = validArgs;
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U2: missing fatherid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const { fatherid: _, ...rest } = validArgs;
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U2: missing file_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const { file_name: _, ...rest } = validArgs;
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U2: missing file_base64_content rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const { file_base64_content: _, ...rest } = validArgs;
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U3: empty file_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ ...validArgs, file_name: "" }).success).toBe(false);
  });

  test("U3: file_name > 255 chars rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ ...validArgs, file_name: "a".repeat(256) }).success,
    ).toBe(false);
  });

  test("U3: empty file_base64_content rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({ ...validArgs, file_base64_content: "" }).success,
    ).toBe(false);
  });
});

describe("drive_upload_file — base64 format check", () => {
  test("raw base64 is accepted", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse(validArgs).success).toBe(true);
  });

  test("REJECTS data-URI prefixed base64", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const dataUri = `data:application/octet-stream;base64,${rawB64}`;
    const result = inputSchema.safeParse({ ...validArgs, file_base64_content: dataUri });
    expect(result.success).toBe(false);
  });

  test("REJECTS data:image/png;base64,... prefix", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const dataUri = `data:image/png;base64,${rawB64}`;
    expect(inputSchema.safeParse({ ...validArgs, file_base64_content: dataUri }).success).toBe(
      false,
    );
  });

  test("REJECTS base64 exceeding 10MB raw (~14MB base64 string)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    // 10 MiB raw = ceil(10*1024*1024 / 3) * 4 = 13,981,016 base64 chars; 15MB string exceeds
    const tooLarge = "A".repeat(15 * 1024 * 1024);
    expect(
      inputSchema.safeParse({ ...validArgs, file_base64_content: tooLarge }).success,
    ).toBe(false);
  });
});

describe("drive_upload_file — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50040, "upload failed");
      }),
    );
    const res = await call(validArgs);
    assertMcpError(res, 50040);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call(validArgs);
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(111111, "odd");
      }),
    );
    const res = await call(validArgs);
    assertMcpError(res, 111111);
    expect(res.content[0]?.text).toContain("odd");
  });
});
