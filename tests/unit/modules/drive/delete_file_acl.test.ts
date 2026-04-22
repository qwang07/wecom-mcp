import { afterEach, beforeEach, describe, test, expect } from "bun:test";
import { registerPermissionTools } from "../../../../src/modules/drive/tools/permission-tools";
import { WeComApiError } from "../../../../src/errors";
import type { PermissionApi } from "../../../../src/modules/drive/api/permission";
import type {
  FileAclDelRequest,
  WeComBaseResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpError, assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubPermissionApi,
  type ToolView,
} from "../../support/drive-test-helpers";

function registerAndGet(api: PermissionApi): ToolView {
  const server = makeServer();
  registerPermissionTools(server, api);
  return getRegisteredTool(server, "drive_delete_file_acl");
}
const stubApi = (fileAclDel: PermissionApi["fileAclDel"]) =>
  stubPermissionApi({ fileAclDel });

const ok: WeComBaseResponse = { errcode: 0, errmsg: "ok" };
const validEntry = { type: 1 as const, userid: "u-1" };

let warnings: string[];
const origWarn = console.warn;
beforeEach(() => {
  warnings = [];
  console.warn = (msg: unknown) => {
    warnings.push(typeof msg === "string" ? msg : String(msg));
  };
});
afterEach(() => {
  console.warn = origWarn;
});

describe("drive_delete_file_acl — U1 success", () => {
  test("forwards fileid + auth_info entries (no auth field)", async () => {
    const calls: FileAclDelRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    const res = await call({ fileid: "f-1", auth_info: [validEntry] });
    assertMcpSuccess(res);
    expect(calls[0]?.fileid).toBe("f-1");
    expect(calls[0]?.auth_info).toHaveLength(1);
    const entry = calls[0]?.auth_info?.[0] as Record<string, unknown> | undefined;
    expect(entry?.auth).toBeUndefined();
  });
});

describe("drive_delete_file_acl — D1 destructive annotation", () => {
  test("registered with destructiveHint: true", () => {
    const { annotations } = registerAndGet(stubApi(async () => ok));
    expect(annotations?.destructiveHint).toBe(true);
  });
});

describe("drive_delete_file_acl — userid required unconditionally", () => {
  test("missing userid rejected (even when departmentid provided)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        fileid: "f",
        auth_info: [{ type: 2, departmentid: 10 }],
      }).success,
    ).toBe(false);
  });

  test("empty userid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        fileid: "f",
        auth_info: [{ type: 1, userid: "" }],
      }).success,
    ).toBe(false);
  });
});

describe("drive_delete_file_acl — U2/U3 zod validation", () => {
  test("U2: missing fileid rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ auth_info: [validEntry] }).success).toBe(false);
  });

  test("U2: missing auth_info rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: "f" }).success).toBe(false);
  });

  test("U3: empty auth_info rejected (min 1)", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(inputSchema.safeParse({ fileid: "f", auth_info: [] }).success).toBe(false);
  });

  test("U3: type outside {1,2} rejected", () => {
    const { inputSchema } = registerAndGet(stubApi(async () => ok));
    expect(
      inputSchema.safeParse({
        fileid: "f",
        auth_info: [{ type: 3, userid: "u" }],
      }).success,
    ).toBe(false);
  });

  test("entry with `auth` field is stripped (not forwarded to API)", async () => {
    const calls: FileAclDelRequest[] = [];
    const { call } = registerAndGet(
      stubApi(async (p) => {
        calls.push(p);
        return ok;
      }),
    );
    await call({
      fileid: "f",
      auth_info: [{ ...validEntry, auth: 1 } as unknown as { type: 1; userid: string }],
    });
    const entry = calls[0]?.auth_info?.[0] as Record<string, unknown> | undefined;
    expect(entry?.auth).toBeUndefined();
  });
});

describe("drive_delete_file_acl — deprecation warning", () => {
  test("console.warn fires per entry with userid-only transition hint", async () => {
    const { call } = registerAndGet(stubApi(async () => ok));
    await call({ fileid: "f", auth_info: [validEntry, { type: 2, userid: "u-2", departmentid: 5 }] });
    expect(warnings.length).toBeGreaterThanOrEqual(2);
    const combined = warnings.join(" ").toLowerCase();
    expect(combined).toContain("deprecated");
    expect(combined).toContain("userid");
  });
});

describe("drive_delete_file_acl — U4/U6/U7 error handling", () => {
  test("U4: non-zero errcode surfaces as MCP error", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(50130, "cannot delete");
      }),
    );
    const res = await call({ fileid: "f", auth_info: [validEntry] });
    assertMcpError(res, 50130);
  });

  test("U6: catalogued errcode 40203 gets Suggestion", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(40203, "deprecated parameter");
      }),
    );
    const res = await call({ fileid: "f", auth_info: [validEntry] });
    assertMcpError(res, 40203);
    expect(res.content[0]?.text).toContain("Suggestion");
  });

  test("U7: unknown errcode falls back to raw errmsg", async () => {
    const { call } = registerAndGet(
      stubApi(async () => {
        throw new WeComApiError(909, "odd");
      }),
    );
    const res = await call({ fileid: "f", auth_info: [validEntry] });
    assertMcpError(res, 909);
    expect(res.content[0]?.text).toContain("odd");
  });
});
