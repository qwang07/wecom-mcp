import { describe, test, expect } from "bun:test";
import { createPermissionApi } from "../../src/api/permission";
import type { ApiClient } from "../../src/api/client";

function createMockClient(response: Record<string, unknown>): ApiClient & { calls: Array<{ endpoint: string; body: unknown }> } {
  const calls: Array<{ endpoint: string; body: unknown }> = [];
  return {
    calls,
    async post<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
      calls.push({ endpoint, body });
      return response as T;
    },
  };
}

describe("createPermissionApi", () => {
  test("spaceAclAdd calls space_acl_add endpoint", async () => {
    const client = createMockClient({});
    const api = createPermissionApi(client);

    await api.spaceAclAdd({
      userid: "u1",
      spaceid: "sp1",
      auth_info: [{ type: 1, userid: "u2", auth: 7 }],
    });
    expect(client.calls[0].endpoint).toBe("space_acl_add");
  });

  test("spaceAclDel calls space_acl_del endpoint", async () => {
    const client = createMockClient({});
    const api = createPermissionApi(client);

    await api.spaceAclDel({
      userid: "u1",
      spaceid: "sp1",
      auth_info: [{ type: 1, userid: "u2", auth: 7 }],
    });
    expect(client.calls[0].endpoint).toBe("space_acl_del");
  });

  test("spaceSetting calls space_setting endpoint", async () => {
    const client = createMockClient({});
    const api = createPermissionApi(client);

    await api.spaceSetting({
      userid: "u1",
      spaceid: "sp1",
      enable_watermark: true,
    });
    expect(client.calls[0].endpoint).toBe("space_setting");
  });

  test("spaceShare calls space_share endpoint", async () => {
    const client = createMockClient({ space_share_url: "https://share.url" });
    const api = createPermissionApi(client);

    const result = await api.spaceShare({ userid: "u1", spaceid: "sp1" });
    expect(result.space_share_url).toBe("https://share.url");
    expect(client.calls[0].endpoint).toBe("space_share");
  });

  test("fileAclAdd calls file_acl_add endpoint", async () => {
    const client = createMockClient({});
    const api = createPermissionApi(client);

    await api.fileAclAdd({
      userid: "u1",
      fileid: "f1",
      auth_info: [{ type: 1, userid: "u2", auth: 7 }],
    });
    expect(client.calls[0].endpoint).toBe("file_acl_add");
  });

  test("fileAclDel calls file_acl_del endpoint", async () => {
    const client = createMockClient({});
    const api = createPermissionApi(client);

    await api.fileAclDel({
      userid: "u1",
      fileid: "f1",
      auth_info: [{ type: 1, userid: "u2", auth: 7 }],
    });
    expect(client.calls[0].endpoint).toBe("file_acl_del");
  });

  test("filePermission calls get_file_permission endpoint", async () => {
    const client = createMockClient({ auth_info: [] });
    const api = createPermissionApi(client);

    const result = await api.filePermission({ userid: "u1", fileid: "f1" });
    expect(result.auth_info).toEqual([]);
    expect(client.calls[0].endpoint).toBe("get_file_permission");
  });

  test("fileSetting calls file_setting endpoint", async () => {
    const client = createMockClient({});
    const api = createPermissionApi(client);

    await api.fileSetting({ userid: "u1", fileid: "f1", auth_scope: 1, auth: 7 });
    expect(client.calls[0].endpoint).toBe("file_setting");
  });

  test("fileShare calls file_share endpoint", async () => {
    const client = createMockClient({ share_url: "https://file.share" });
    const api = createPermissionApi(client);

    const result = await api.fileShare({ userid: "u1", fileid: "f1" });
    expect(result.share_url).toBe("https://file.share");
    expect(client.calls[0].endpoint).toBe("file_share");
  });
});
