import { describe, test, expect } from "bun:test";
import { createFileApi } from "../../src/api/file";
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

describe("createFileApi", () => {
  test("list calls file_list endpoint with pagination params", async () => {
    const client = createMockClient({
      has_more: false,
      next_start: 0,
      file_list: { item: [] },
    });
    const api = createFileApi(client);

    const result = await api.list({
      userid: "u1",
      spaceid: "sp1",
      fatherid: "root",
      start: 0,
      limit: 100,
    });

    expect(result.has_more).toBe(false);
    expect(client.calls[0].endpoint).toBe("file_list");
    expect(client.calls[0].body).toEqual({
      userid: "u1",
      spaceid: "sp1",
      fatherid: "root",
      start: 0,
      limit: 100,
    });
  });

  test("info calls file_info endpoint", async () => {
    const client = createMockClient({
      file_info: { fileid: "f1", file_name: "test.txt" },
    });
    const api = createFileApi(client);

    const result = await api.info({ userid: "u1", fileid: "f1" });
    expect(result.file_info.fileid).toBe("f1");
    expect(client.calls[0].endpoint).toBe("file_info");
  });

  test("download calls file_download endpoint", async () => {
    const client = createMockClient({
      download_url: "https://example.com/file",
      cookie_name: "ck",
      cookie_value: "val",
    });
    const api = createFileApi(client);

    const result = await api.download({ userid: "u1", fileid: "f1" });
    expect(result.download_url).toBe("https://example.com/file");
    expect(client.calls[0].endpoint).toBe("file_download");
  });

  test("create calls file_create endpoint", async () => {
    const client = createMockClient({ fileid: "new_f" });
    const api = createFileApi(client);

    const result = await api.create({
      userid: "u1",
      spaceid: "sp1",
      fatherid: "root",
      file_type: 1,
      file_name: "new_folder",
    });

    expect(result.fileid).toBe("new_f");
    expect(client.calls[0].endpoint).toBe("file_create");
  });

  test("rename calls file_rename endpoint", async () => {
    const client = createMockClient({ file: { fileid: "f1" } });
    const api = createFileApi(client);

    await api.rename({ userid: "u1", fileid: "f1", new_name: "renamed.txt" });
    expect(client.calls[0].endpoint).toBe("file_rename");
  });

  test("move calls file_move endpoint", async () => {
    const client = createMockClient({ file_list: { item: [] } });
    const api = createFileApi(client);

    await api.move({ userid: "u1", fatherid: "dest", fileid: ["f1", "f2"] });
    expect(client.calls[0].endpoint).toBe("file_move");
  });

  test("delete calls file_delete endpoint", async () => {
    const client = createMockClient({});
    const api = createFileApi(client);

    await api.delete({ userid: "u1", fileid: ["f1"] });
    expect(client.calls[0].endpoint).toBe("file_delete");
  });

  test("upload calls file_upload endpoint", async () => {
    const client = createMockClient({ fileid: "uploaded_f" });
    const api = createFileApi(client);

    const result = await api.upload({
      userid: "u1",
      spaceid: "sp1",
      fatherid: "root",
      file_name: "test.txt",
      file_base64_content: "dGVzdA==",
    });

    expect(result.fileid).toBe("uploaded_f");
    expect(client.calls[0].endpoint).toBe("file_upload");
  });
});
