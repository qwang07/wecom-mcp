import { loadConfig } from "../src/config";
import { createTokenManager } from "../src/auth/token-manager";
import { createApiClient } from "../src/api/client";
import { createSpaceApi } from "../src/api/space";
import { createFileApi } from "../src/api/file";
import { createPermissionApi } from "../src/api/permission";

const config = loadConfig();

export const tokenManager = createTokenManager(config);
export const apiClient = createApiClient(tokenManager);
export const spaceApi = createSpaceApi(apiClient);
export const fileApi = createFileApi(apiClient);
export const permissionApi = createPermissionApi(apiClient);
