import { describe, test, expect } from "bun:test";
import { registerDrivePrompts } from "../../../../src/modules/drive/prompts";
import { registerDriveResources } from "../../../../src/modules/drive/resources";
import {
  getPromptText,
  getRegisteredPrompt,
  getRegisteredResourceTemplates,
  makeServer,
  stubFileApi,
  stubSpaceApi,
  stubSpaceCache,
} from "../../support/drive-test-helpers";

describe("drive resources — registration", () => {
  test("registers 3 templated resources + 1 list resource under wecom-drive:// scheme", () => {
    const server = makeServer();
    registerDriveResources(server, stubSpaceApi({}), stubFileApi({}), stubSpaceCache());
    const names = Object.keys(getRegisteredResourceTemplates(server));
    expect(names).toContain("space-info");
    expect(names).toContain("file-list");
    expect(names).toContain("file-info");
    // List resource is keyed by URI (static, not ResourceTemplate)
    const staticResources = Object.keys(
      (server as unknown as { _registeredResources: Record<string, unknown> })
        ._registeredResources,
    );
    expect(staticResources).toContain("wecom-drive://spaces");
  });
});

describe("drive prompts — registration", () => {
  test("registers 3 prompts", () => {
    const server = makeServer();
    registerDrivePrompts(server);
    // getRegisteredPrompt throws if a name is not registered — this asserts all 3 exist.
    expect(getRegisteredPrompt(server, "organize-space")).toBeDefined();
    expect(getRegisteredPrompt(server, "share-file")).toBeDefined();
    expect(getRegisteredPrompt(server, "audit-permissions")).toBeDefined();
  });
});

describe("drive prompts — text references drive_* tools only, no wecom_* leaks", () => {
  test("organize-space references drive_list_files and drive_move_file", async () => {
    const server = makeServer();
    registerDrivePrompts(server);
    const text = await getPromptText(server, "organize-space", { spaceid: "s1" });
    expect(text).toContain("drive_list_files");
    expect(text).toContain("drive_move_file");
    expect(text).not.toMatch(/wecom_/);
  });

  test("share-file references drive_get_file_info / drive_get_file_permission / drive_add_file_acl / drive_share_file", async () => {
    const server = makeServer();
    registerDrivePrompts(server);
    const text = await getPromptText(server, "share-file", { fileid: "f1" });
    expect(text).toContain("drive_get_file_info");
    expect(text).toContain("drive_get_file_permission");
    expect(text).toContain("drive_add_file_acl");
    expect(text).toContain("drive_share_file");
    expect(text).not.toMatch(/wecom_/);
  });

  test("audit-permissions references drive_get_space_info / drive_list_files / drive_get_file_permission", async () => {
    const server = makeServer();
    registerDrivePrompts(server);
    const text = await getPromptText(server, "audit-permissions", { spaceid: "s1" });
    expect(text).toContain("drive_get_space_info");
    expect(text).toContain("drive_list_files");
    expect(text).toContain("drive_get_file_permission");
    expect(text).not.toMatch(/wecom_/);
  });
});

describe("drive prompts — no deprecated userid references", () => {
  test("organize-space argsSchema has no userid", () => {
    const server = makeServer();
    registerDrivePrompts(server);
    const prompt = getRegisteredPrompt(server, "organize-space");
    expect(Object.keys(prompt.argsSchema ?? {})).not.toContain("userid");
  });

  test("share-file argsSchema has no userid", () => {
    const server = makeServer();
    registerDrivePrompts(server);
    const prompt = getRegisteredPrompt(server, "share-file");
    expect(Object.keys(prompt.argsSchema ?? {})).not.toContain("userid");
  });

  test("audit-permissions argsSchema has no userid", () => {
    const server = makeServer();
    registerDrivePrompts(server);
    const prompt = getRegisteredPrompt(server, "audit-permissions");
    expect(Object.keys(prompt.argsSchema ?? {})).not.toContain("userid");
  });

  test("organize-space prompt text does not include userid: template interpolation", async () => {
    const server = makeServer();
    registerDrivePrompts(server);
    const text = await getPromptText(server, "organize-space", { spaceid: "s1" });
    expect(text).not.toMatch(/userid:/i);
  });

  test("share-file prompt text does not include userid: template interpolation", async () => {
    const server = makeServer();
    registerDrivePrompts(server);
    const text = await getPromptText(server, "share-file", { fileid: "f1" });
    expect(text).not.toMatch(/userid:/i);
  });

  test("audit-permissions prompt text does not include userid: template interpolation", async () => {
    const server = makeServer();
    registerDrivePrompts(server);
    const text = await getPromptText(server, "audit-permissions", { spaceid: "s1" });
    expect(text).not.toMatch(/userid:/i);
  });
});
