import { describe, test, expect } from "bun:test";
import { registerFileTools } from "../../../../src/modules/drive/tools/file-tools";
import { WeComApiError } from "../../../../src/errors";
import type { FileApi } from "../../../../src/modules/drive/api/file";
import type { FileCreateResponse, FileCreateRequest} from "../../../../src/modules/drive/api/types";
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
  return getRegisteredTool(server, "drive_create_file");
}
const stubApi = (create: FileApi["create"]) => stubFileApi({ create });

const ok: FileCreateResponse = { errcode: 0, errmsg: "ok", fileid: "f-new" };

const validArgs = {
  spaceid: "s1",
  fatherid: "s1",
  file_type: 3,
  file_name: "new doc",
};

describe("drive_create_file — U1 success", () => {
  test("valid input forwards all fields and returns fileid", async () => {
    const calls: FileCreateRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call(validArgs);
    assertMcpSuccess(res, (data: FileCreateResponse) => {
      expect(data.fileid).toBe("f-new");
    });
    expect(calls[0]).toEqual(validArgs);
  });
});

describe("drive_create_file — U2/U3 zod input validation", () => {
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

  test("U2: missing file_type rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const { file_type: _, ...rest } = validArgs;
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U2: missing file_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const { file_name: _, ...rest } = validArgs;
    expect(inputSchema.safeParse(rest).success).toBe(false);
  });

  test("U3: empty file_name rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ ...validArgs, file_name: "" }).success).toBe(false);
  });

  test("U3: file_name > 255 chars rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const longName = "a".repeat(256);
    expect(inputSchema.safeParse({ ...validArgs, file_name: longName }).success).toBe(false);
  });

  test("U3: file_name == 255 chars accepted (boundary)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    const boundary = "a".repeat(255);
    expect(inputSchema.safeParse({ ...validArgs, file_name: boundary }).success).toBe(true);
  });
});

describe("drive_create_file — file_type enum restriction", () => {
  test("accepts file_type = 1 (folder)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ ...validArgs, file_type: 1 }).success).toBe(true);
  });

  test("accepts file_type = 3 (doc)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ ...validArgs, file_type: 3 }).success).toBe(true);
  });

  test("accepts file_type = 4 (sheet)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ ...validArgs, file_type: 4 }).success).toBe(true);
  });

  test("REJECTS file_type = 2 (regular file — must use file_upload)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ ...validArgs, file_type: 2 }).success).toBe(false);
  });

  test("REJECTS file_type = 5 (form — not creatable via this endpoint)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ ...validArgs, file_type: 5 }).success).toBe(false);
  });

  test("REJECTS file_type = 6 (slides — not creatable via this endpoint)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ ...validArgs, file_type: 6 }).success).toBe(false);
  });

  test("REJECTS file_type = 10 (smartsheet — not creatable via this endpoint)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ ...validArgs, file_type: 10 }).success).toBe(false);
  });

  test("REJECTS file_type = 0", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ ...validArgs, file_type: 0 }).success).toBe(false);
  });
});

describe("drive_create_file — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50030, "cannot create");
      }),
    );
    const res = await call(validArgs);
    assertMcpError(res, 50030);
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
        throw new WeComApiError(222222, "weird");
      }),
    );
    const res = await call(validArgs);
    assertMcpError(res, 222222);
    expect(res.content[0]?.text).toContain("weird");
  });
});
