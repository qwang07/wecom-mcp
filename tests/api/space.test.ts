import { describe, test, expect } from "bun:test";
import { createSpaceApi } from "../../src/api/space";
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

describe("createSpaceApi", () => {
  test("create calls space_create endpoint", async () => {
    const client = createMockClient({ spaceid: "sp_new" });
    const api = createSpaceApi(client);

    const result = await api.create({ userid: "u1", space_name: "My Space" });
    expect(result.spaceid).toBe("sp_new");
    expect(client.calls[0].endpoint).toBe("space_create");
  });

  test("info calls space_info endpoint", async () => {
    const client = createMockClient({
      space_info: { spaceid: "sp1", space_name: "Test" },
    });
    const api = createSpaceApi(client);

    const result = await api.info({ userid: "u1", spaceid: "sp1" });
    expect(result.space_info.spaceid).toBe("sp1");
    expect(client.calls[0].endpoint).toBe("space_info");
  });

  test("rename calls space_rename endpoint", async () => {
    const client = createMockClient({});
    const api = createSpaceApi(client);

    await api.rename({ userid: "u1", spaceid: "sp1", space_name: "New Name" });
    expect(client.calls[0].endpoint).toBe("space_rename");
  });

  test("dismiss calls space_dismiss endpoint", async () => {
    const client = createMockClient({});
    const api = createSpaceApi(client);

    await api.dismiss({ userid: "u1", spaceid: "sp1" });
    expect(client.calls[0].endpoint).toBe("space_dismiss");
  });
});
