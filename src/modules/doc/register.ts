import { homedir } from "node:os";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { DOC_BASE_URL, createApiClient } from "../../api/client";
import type { TokenManager } from "../../auth/token-manager";
import { createContentApi } from "./api/content";
import { createDocPermissionApi } from "./api/permission";
import { createDocumentApi } from "./api/document";
import { createFormApi } from "./api/form";
import { createImageApi } from "./api/image";
import { createSmartsheetApi } from "./api/smartsheet";
import { createFormCache, type FormCache } from "./cache";
import { registerDocResources } from "./resources";
import { registerDocContentTools } from "./tools/doc-content-tools";
import { registerDocManagementTools } from "./tools/doc-management-tools";
import { registerDocPermissionTools } from "./tools/permission-tools";
import { registerFormTools } from "./tools/form-tools";
import { registerImageTools } from "./tools/image-tools";
import { registerSmartsheetTools } from "./tools/smartsheet-tools";

export function registerDoc(
  server: McpServer,
  tokenManager: TokenManager,
  corpId: string,
  options: { cacheDir?: string; formCache?: FormCache } = {},
): void {
  const client = createApiClient(tokenManager, { baseUrl: DOC_BASE_URL });
  const documentApi = createDocumentApi(client);
  const contentApi = createContentApi(client);
  const smartsheetApi = createSmartsheetApi(client);
  const formApi = createFormApi(client);
  const permissionApi = createDocPermissionApi(client);
  const imageApi = createImageApi(client);
  const formCache =
    options.formCache ??
    createFormCache({
      corpId,
      cacheDir: options.cacheDir ?? join(homedir(), ".wecom-mcp"),
    });
  registerDocManagementTools(server, documentApi);
  registerDocContentTools(server, contentApi);
  registerSmartsheetTools(server, smartsheetApi);
  registerFormTools(server, formApi, formCache);
  registerDocPermissionTools(server, permissionApi);
  registerImageTools(server, imageApi);
  registerDocResources(server, formCache);
}
