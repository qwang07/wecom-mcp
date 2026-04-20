import { describe, test, expect } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerDrivePrompts } from "../../../../src/modules/drive/prompts";
import { registerDriveResources } from "../../../../src/modules/drive/resources";
import type { FileApi } from "../../../../src/modules/drive/api/file";
import type { SpaceApi } from "../../../../src/modules/drive/api/space";

function stubSpaceApi(): SpaceApi {
  const notMocked = async () => {
    throw new Error("SpaceApi method not mocked");
  };
  return {
    info: notMocked as unknown as SpaceApi["info"],
    create: notMocked as unknown as SpaceApi["create"],
    rename: notMocked as unknown as SpaceApi["rename"],
    dismiss: notMocked as unknown as SpaceApi["dismiss"],
  };
}

function stubFileApi(): FileApi {
  const notMocked = async () => {
    throw new Error("FileApi method not mocked");
  };
  return {
    list: notMocked as unknown as FileApi["list"],
    info: notMocked as unknown as FileApi["info"],
    download: notMocked as unknown as FileApi["download"],
    create: notMocked as unknown as FileApi["create"],
    rename: notMocked as unknown as FileApi["rename"],
    move: notMocked as unknown as FileApi["move"],
    delete: notMocked as unknown as FileApi["delete"],
    upload: notMocked as unknown as FileApi["upload"],
    uploadInit: notMocked as unknown as FileApi["uploadInit"],
    uploadPart: notMocked as unknown as FileApi["uploadPart"],
  };
}

type RegisteredResource = {
  uriTemplate?: { _uriTemplate?: string };
  resourceTemplate?: { _uriTemplate?: string };
  metadata?: { description?: string };
};

type RegisteredPrompt = {
  argsSchema?: Record<string, unknown>;
  callback: (args: unknown, extra: unknown) => Promise<{
    messages: Array<{ role: string; content: { type: string; text: string } }>;
  }>;
};

describe("drive resources — registration", () => {
  test("registers 3 resource templates under wecom-drive:// scheme", () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    registerDriveResources(server, stubSpaceApi(), stubFileApi());
    const resources = (
      server as unknown as {
        _registeredResourceTemplates: Record<string, RegisteredResource>;
      }
    )._registeredResourceTemplates;
    const names = Object.keys(resources);
    expect(names).toContain("space-info");
    expect(names).toContain("file-list");
    expect(names).toContain("file-info");
  });
});

describe("drive prompts — registration", () => {
  test("registers 3 prompts", () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    registerDrivePrompts(server);
    const prompts = (
      server as unknown as { _registeredPrompts: Record<string, RegisteredPrompt> }
    )._registeredPrompts;
    const names = Object.keys(prompts);
    expect(names).toContain("organize-space");
    expect(names).toContain("share-file");
    expect(names).toContain("audit-permissions");
  });
});

async function getPromptText(server: McpServer, name: string, args: Record<string, string>) {
  const prompts = (
    server as unknown as { _registeredPrompts: Record<string, RegisteredPrompt> }
  )._registeredPrompts;
  const prompt = prompts[name];
  if (!prompt) throw new Error(`Prompt ${name} not registered`);
  const result = await prompt.callback(args, {});
  return result.messages.map((m) => m.content.text).join("\n");
}

describe("drive prompts — text references drive_* tools only, no wecom_* leaks", () => {
  test("organize-space references drive_file_list and drive_file_move", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    registerDrivePrompts(server);
    const text = await getPromptText(server, "organize-space", { spaceid: "s1" });
    expect(text).toContain("drive_file_list");
    expect(text).toContain("drive_file_move");
    expect(text).not.toMatch(/wecom_/);
  });

  test("share-file references drive_file_info / drive_file_permission / drive_file_acl_add / drive_file_share", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    registerDrivePrompts(server);
    const text = await getPromptText(server, "share-file", { fileid: "f1" });
    expect(text).toContain("drive_file_info");
    expect(text).toContain("drive_file_permission");
    expect(text).toContain("drive_file_acl_add");
    expect(text).toContain("drive_file_share");
    expect(text).not.toMatch(/wecom_/);
  });

  test("audit-permissions references drive_space_info / drive_file_list / drive_file_permission", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    registerDrivePrompts(server);
    const text = await getPromptText(server, "audit-permissions", { spaceid: "s1" });
    expect(text).toContain("drive_space_info");
    expect(text).toContain("drive_file_list");
    expect(text).toContain("drive_file_permission");
    expect(text).not.toMatch(/wecom_/);
  });
});

describe("drive prompts — no deprecated userid references", () => {
  test("organize-space argsSchema has no userid", () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    registerDrivePrompts(server);
    const prompts = (
      server as unknown as { _registeredPrompts: Record<string, RegisteredPrompt> }
    )._registeredPrompts;
    expect(Object.keys(prompts["organize-space"]?.argsSchema ?? {})).not.toContain("userid");
  });

  test("share-file argsSchema has no userid", () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    registerDrivePrompts(server);
    const prompts = (
      server as unknown as { _registeredPrompts: Record<string, RegisteredPrompt> }
    )._registeredPrompts;
    expect(Object.keys(prompts["share-file"]?.argsSchema ?? {})).not.toContain("userid");
  });

  test("audit-permissions argsSchema has no userid", () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    registerDrivePrompts(server);
    const prompts = (
      server as unknown as { _registeredPrompts: Record<string, RegisteredPrompt> }
    )._registeredPrompts;
    expect(Object.keys(prompts["audit-permissions"]?.argsSchema ?? {})).not.toContain("userid");
  });

  test("organize-space prompt text does not include userid: template interpolation", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    registerDrivePrompts(server);
    const text = await getPromptText(server, "organize-space", { spaceid: "s1" });
    expect(text).not.toMatch(/userid:/i);
  });

  test("share-file prompt text does not include userid: template interpolation", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    registerDrivePrompts(server);
    const text = await getPromptText(server, "share-file", { fileid: "f1" });
    expect(text).not.toMatch(/userid:/i);
  });

  test("audit-permissions prompt text does not include userid: template interpolation", async () => {
    const server = new McpServer({ name: "test", version: "0.1.0" });
    registerDrivePrompts(server);
    const text = await getPromptText(server, "audit-permissions", { spaceid: "s1" });
    expect(text).not.toMatch(/userid:/i);
  });
});
