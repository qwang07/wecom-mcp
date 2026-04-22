import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { FileApi } from "../../../src/modules/drive/api/file";
import type { PermissionApi } from "../../../src/modules/drive/api/permission";
import type { SpaceApi } from "../../../src/modules/drive/api/space";
import type { McpToolResult } from "../../../src/errors";

/**
 * Fresh McpServer for an isolated test case. Use `registerX` functions on it,
 * then `getRegisteredTool / Prompt / ResourceTemplate` to inspect registrations.
 */
export function makeServer(): McpServer {
  return new McpServer({ name: "test", version: "0.1.0" });
}

const notMocked = async (): Promise<never> => {
  throw new Error("Drive API method not mocked for this test");
};
const unmocked = notMocked as unknown;

export function stubSpaceApi(overrides: Partial<SpaceApi>): SpaceApi {
  return {
    create: unmocked as SpaceApi["create"],
    info: unmocked as SpaceApi["info"],
    rename: unmocked as SpaceApi["rename"],
    dismiss: unmocked as SpaceApi["dismiss"],
    ...overrides,
  };
}

export function stubFileApi(overrides: Partial<FileApi>): FileApi {
  return {
    list: unmocked as FileApi["list"],
    info: unmocked as FileApi["info"],
    download: unmocked as FileApi["download"],
    create: unmocked as FileApi["create"],
    rename: unmocked as FileApi["rename"],
    move: unmocked as FileApi["move"],
    delete: unmocked as FileApi["delete"],
    upload: unmocked as FileApi["upload"],
    uploadInit: unmocked as FileApi["uploadInit"],
    uploadPart: unmocked as FileApi["uploadPart"],
    ...overrides,
  };
}

export function stubPermissionApi(overrides: Partial<PermissionApi>): PermissionApi {
  return {
    spaceAclAdd: unmocked as PermissionApi["spaceAclAdd"],
    spaceAclDel: unmocked as PermissionApi["spaceAclDel"],
    spaceSetting: unmocked as PermissionApi["spaceSetting"],
    spaceShare: unmocked as PermissionApi["spaceShare"],
    fileAclAdd: unmocked as PermissionApi["fileAclAdd"],
    fileAclDel: unmocked as PermissionApi["fileAclDel"],
    fileSetting: unmocked as PermissionApi["fileSetting"],
    fileShare: unmocked as PermissionApi["fileShare"],
    filePermission: unmocked as PermissionApi["filePermission"],
    ...overrides,
  };
}

type ToolAnnotations = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
};

type RegisteredToolInternals = {
  handler: (args: unknown, extra: unknown) => Promise<McpToolResult>;
  inputSchema: { safeParse: (data: unknown) => { success: boolean } };
  annotations?: ToolAnnotations;
  description?: string;
};

export interface ToolView {
  inputSchema: RegisteredToolInternals["inputSchema"];
  annotations: ToolAnnotations | undefined;
  description: string | undefined;
  call: (args: unknown) => Promise<McpToolResult>;
}

export function getRegisteredTool(server: McpServer, name: string): ToolView {
  const tools = (
    server as unknown as { _registeredTools: Record<string, RegisteredToolInternals> }
  )._registeredTools;
  const tool = tools[name];
  if (!tool) throw new Error(`Tool ${name} not registered`);
  return {
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
    description: tool.description,
    call: (args) => tool.handler(args, {}),
  };
}

interface RegisteredPromptInternals {
  argsSchema?: Record<string, unknown>;
  callback: (
    args: unknown,
    extra: unknown,
  ) => Promise<{ messages: Array<{ role: string; content: { type: string; text: string } }> }>;
}

export function getRegisteredPrompt(server: McpServer, name: string): RegisteredPromptInternals {
  const prompts = (
    server as unknown as { _registeredPrompts: Record<string, RegisteredPromptInternals> }
  )._registeredPrompts;
  const prompt = prompts[name];
  if (!prompt) throw new Error(`Prompt ${name} not registered`);
  return prompt;
}

export async function getPromptText(
  server: McpServer,
  name: string,
  args: Record<string, string>,
): Promise<string> {
  const prompt = getRegisteredPrompt(server, name);
  const result = await prompt.callback(args, {});
  return result.messages.map((m) => m.content.text).join("\n");
}

export function getRegisteredResourceTemplates(
  server: McpServer,
): Record<string, unknown> {
  return (
    server as unknown as { _registeredResourceTemplates: Record<string, unknown> }
  )._registeredResourceTemplates;
}
