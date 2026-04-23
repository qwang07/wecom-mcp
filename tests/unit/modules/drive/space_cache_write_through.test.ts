import { describe, expect, test } from "bun:test";
import { registerSpaceTools } from "../../../../src/modules/drive/tools/space-tools";
import { WeComApiError } from "../../../../src/errors";
import type { SpaceApi } from "../../../../src/modules/drive/api/space";
import type {
  SpaceCreateResponse,
  SpaceInfoResponse,
  WeComBaseResponse,
} from "../../../../src/modules/drive/api/types";
import { assertMcpSuccess } from "../../support/assertions";
import {
  getRegisteredTool,
  makeServer,
  stubSpaceApi,
  stubSpaceCache,
  throwingSpaceCache,
} from "../../support/drive-test-helpers";

const createRes: SpaceCreateResponse = {
  errcode: 0,
  errmsg: "ok",
  spaceid: "s.ww1.abc123",
};

const infoRes: SpaceInfoResponse = {
  errcode: 0,
  errmsg: "ok",
  space_info: {
    spaceid: "s.ww1.abc123",
    space_name: "Team Alpha",
    space_sub_type: 0,
    auth_info: [],
    secure_setting: {},
  },
} as unknown as SpaceInfoResponse;

const okRes: WeComBaseResponse = { errcode: 0, errmsg: "ok" };

describe("drive_create_space — T-H.1 cache write-through", () => {
  test("on success recordCreate called with returned spaceid + space_name", async () => {
    const cache = stubSpaceCache();
    const server = makeServer();
    registerSpaceTools(
      server,
      stubSpaceApi({ create: async () => createRes }),
      cache,
    );
    await getRegisteredTool(server, "drive_create_space").call({
      space_name: "New Team",
    });
    const create = cache.callLog.find((c) => c.method === "recordCreate");
    expect(create).toEqual({
      method: "recordCreate",
      spaceid: "s.ww1.abc123",
      space_name: "New Team",
    });
  });

  test("on API error cache is NOT written", async () => {
    const cache = stubSpaceCache();
    const server = makeServer();
    registerSpaceTools(
      server,
      stubSpaceApi({
        create: async () => {
          throw new WeComApiError(500, "boom");
        },
      }),
      cache,
    );
    await getRegisteredTool(server, "drive_create_space").call({
      space_name: "doomed",
    });
    expect(cache.callLog).toEqual([]);
  });

  test("cache-write failure does NOT fail the tool handler (I2 pattern)", async () => {
    const origErr = console.error;
    console.error = () => {};
    try {
      const server = makeServer();
      registerSpaceTools(
        server,
        stubSpaceApi({ create: async () => createRes }),
        throwingSpaceCache("ENOSPC"),
      );
      const res = await getRegisteredTool(server, "drive_create_space").call({
        space_name: "X",
      });
      assertMcpSuccess(res, (data: SpaceCreateResponse) => {
        expect(data.spaceid).toBe("s.ww1.abc123");
      });
    } finally {
      console.error = origErr;
    }
  });
});

describe("drive_get_space_info — T-H.1 cache write-through", () => {
  test("recordFetch called with fetched snapshot + space_name", async () => {
    const cache = stubSpaceCache();
    const server = makeServer();
    registerSpaceTools(
      server,
      stubSpaceApi({ info: async () => infoRes }),
      cache,
    );
    await getRegisteredTool(server, "drive_get_space_info").call({
      spaceid: "s.ww1.abc123",
    });
    const fetched = cache.callLog.find((c) => c.method === "recordFetch");
    expect(fetched).toMatchObject({
      method: "recordFetch",
      spaceid: "s.ww1.abc123",
      space_name: "Team Alpha",
    });
    expect((fetched as { snapshot: unknown }).snapshot).toBe(infoRes);
  });
});

describe("drive_rename_space — T-H.1 cache write-through", () => {
  test("recordUpdate called with new name", async () => {
    const cache = stubSpaceCache();
    const server = makeServer();
    registerSpaceTools(
      server,
      stubSpaceApi({ rename: async () => okRes }),
      cache,
    );
    await getRegisteredTool(server, "drive_rename_space").call({
      spaceid: "s.ww1.abc123",
      space_name: "Team Alpha v2",
    });
    expect(cache.callLog).toEqual([
      {
        method: "recordUpdate",
        spaceid: "s.ww1.abc123",
        space_name: "Team Alpha v2",
      },
    ]);
  });
});

describe("drive_dismiss_space — T-H.1 auto-evict", () => {
  test("on successful dismiss, cache auto-evicts the entry", async () => {
    const cache = stubSpaceCache({
      "s.ww1.abc123": { spaceid: "s.ww1.abc123", space_name: "Team Alpha" },
    });
    const server = makeServer();
    registerSpaceTools(
      server,
      stubSpaceApi({ dismiss: async () => okRes }),
      cache,
    );
    await getRegisteredTool(server, "drive_dismiss_space").call({
      spaceid: "s.ww1.abc123",
    });
    const evict = cache.callLog.find((c) => c.method === "evict");
    expect(evict).toEqual({
      method: "evict",
      spaceid: "s.ww1.abc123",
      existed: true,
    });
    expect(await cache.get("s.ww1.abc123")).toBeUndefined();
  });

  test("on dismiss failure, cache is NOT touched", async () => {
    const cache = stubSpaceCache({
      "s.ww1.abc123": { spaceid: "s.ww1.abc123" },
    });
    const server = makeServer();
    registerSpaceTools(
      server,
      stubSpaceApi({
        dismiss: async () => {
          throw new WeComApiError(500, "nope");
        },
      }),
      cache,
    );
    await getRegisteredTool(server, "drive_dismiss_space").call({
      spaceid: "s.ww1.abc123",
    });
    // No evict in log; entry still present.
    expect(cache.callLog.filter((c) => c.method === "evict")).toEqual([]);
    expect(await cache.get("s.ww1.abc123")).toBeDefined();
  });
});

describe("drive_evict_space_cache — T-H.1 manual tool", () => {
  test("registered with destructiveHint: true, no readOnlyHint", () => {
    const server = makeServer();
    registerSpaceTools(server, stubSpaceApi({}), stubSpaceCache());
    const { annotations } = getRegisteredTool(server, "drive_evict_space_cache");
    expect(annotations?.destructiveHint).toBe(true);
    expect(annotations?.readOnlyHint).toBeUndefined();
  });

  test("returns {existed: true} when entry cached + evicts it", async () => {
    const cache = stubSpaceCache({
      "s.ww1.abc123": { spaceid: "s.ww1.abc123" },
    });
    const server = makeServer();
    registerSpaceTools(server, stubSpaceApi({}), cache);
    const res = await getRegisteredTool(server, "drive_evict_space_cache").call({
      spaceid: "s.ww1.abc123",
    });
    assertMcpSuccess(res, (data: { existed: boolean }) => {
      expect(data.existed).toBe(true);
    });
    expect(await cache.get("s.ww1.abc123")).toBeUndefined();
  });

  test("returns {existed: false} for unknown id (idempotent)", async () => {
    const server = makeServer();
    registerSpaceTools(server, stubSpaceApi({}), stubSpaceCache());
    const res = await getRegisteredTool(server, "drive_evict_space_cache").call({
      spaceid: "unknown",
    });
    assertMcpSuccess(res, (data: { existed: boolean }) => {
      expect(data.existed).toBe(false);
    });
  });

  test("does NOT call any Space API (local-only)", async () => {
    let apiCalls = 0;
    const api = stubSpaceApi({
      create: async () => {
        apiCalls++;
        throw new Error("should not be reached");
      },
      dismiss: async () => {
        apiCalls++;
        throw new Error("should not be reached");
      },
    });
    const server = makeServer();
    registerSpaceTools(server, api, stubSpaceCache({ x: { spaceid: "x" } }));
    await getRegisteredTool(server, "drive_evict_space_cache").call({
      spaceid: "x",
    });
    expect(apiCalls).toBe(0);
  });

  test("U2/U3 zod: missing spaceid rejected", () => {
    const server = makeServer();
    registerSpaceTools(server, stubSpaceApi({}), stubSpaceCache());
    const { inputSchema } = getRegisteredTool(server, "drive_evict_space_cache");
    expect(inputSchema.safeParse({}).success).toBe(false);
    expect(inputSchema.safeParse({ spaceid: "" }).success).toBe(false);
  });
});
