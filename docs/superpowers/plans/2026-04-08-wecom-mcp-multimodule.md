# wecom-mcp Multimodule + Approval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rename `wecom-drive-mcp` to `wecom-mcp`, migrate drive code into a `src/modules/drive/` module, and add two new modules: `approval` (6 tools) and `contact` (3 read-only tools). Share a single `TokenManager` across modules via a parameterized `ApiClient`.

**Architecture:** Three sibling modules under `src/modules/`, each exposing a single `register(server, tokenManager)` entry point. `src/auth/` and `src/api/client.ts` stay as shared infrastructure. `api/client.ts` gains a required `baseUrl` option so each module can point at its own WeCom endpoint subtree. All tools are renamed to use module prefixes (`drive_*` / `approval_*` / `contact_*`, replacing the current `wecom_*` prefix).

**Tech Stack:** Bun, TypeScript (strict), `@modelcontextprotocol/sdk`, `zod`, `bun:test`.

**Spec:** `docs/superpowers/specs/2026-04-08-wecom-mcp-multimodule-design.md`

---

## Pre-flight

Before starting, make sure:

- Working in a clean worktree (no uncommitted changes beyond this plan file).
- `bun test` currently passes against the existing `wecom-drive-mcp` code — if not, stop and triage before starting the refactor.
- `.env` has `WECOM_CORP_ID` and `WECOM_CORP_SECRET` for the existing drive integration tests.
- **Before Task 6 (contact)**: add `TEST_USERID` and `TEST_DEPARTMENT_ID` to `.env`. `TEST_DEPARTMENT_ID=1` is the WeCom root department and a safe default.
- **Before Task 9 (approval writes)**: log into WeCom admin backend, create an approval template named `[MCP-TEST]` with minimal required fields (a Text control and a Textarea control), and add its template id to `.env` as `TEST_APPROVAL_TEMPLATE_ID`. The self-built app must have the "审批" and "通讯录同步" permissions enabled for the same `WECOM_CORP_SECRET`.

---

## Task 1: Rename package to wecom-mcp

**Files:**
- Modify: `package.json`
- Modify: `src/index.ts:21-24`
- Modify: `README.md` (if present, update project name/description only)

- [ ] **Step 1: Update `package.json` identifiers**

Replace the `name`, `description`, and `bin` key:

```json
{
  "name": "wecom-mcp",
  "version": "0.2.0",
  "description": "WeCom MCP Server - AI integration for WeCom capabilities (drive, approval, contact)",
  "type": "module",
  "main": "src/index.ts",
  "bin": {
    "wecom-mcp": "src/index.ts"
  },
  "scripts": {
    "start": "bun run src/index.ts",
    "dev": "bun --watch src/index.ts",
    "test": "bun test",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.12.1",
    "zod": "^3.25.28"
  },
  "devDependencies": {
    "@types/bun": "latest",
    "typescript": "^5.8.2"
  }
}
```

- [ ] **Step 2: Update MCP server name in `src/index.ts`**

Change lines 21-24 from `name: "wecom-drive", version: "0.1.0"` to:

```ts
const server = new McpServer({
  name: "wecom-mcp",
  version: "0.2.0",
});
```

- [ ] **Step 3: Update README if it references the old name**

Run `grep -l "wecom-drive-mcp\|wecom-drive " README.md 2>/dev/null` — if it matches, replace `wecom-drive-mcp` with `wecom-mcp` and any "WeCom Drive MCP" with "WeCom MCP" in prose only. If no README exists, skip.

- [ ] **Step 4: Verify baseline still green**

Run: `bun run typecheck && bun test`
Expected: typecheck clean, all existing tests pass (nothing logical changed).

- [ ] **Step 5: Commit**

```bash
git add package.json src/index.ts README.md 2>/dev/null
git commit -m "chore: rename to wecom-mcp"
```

---

## Task 2: Parameterize `ApiClient.baseUrl`

**Files:**
- Modify: `src/api/client.ts`
- Modify: `src/index.ts:6,16` (update client construction)
- Modify: `tests/setup.ts:4,13` (update client construction)
- Modify: any other callers found via grep

- [ ] **Step 1: Find all callers of `createApiClient`**

Run: `grep -rn "createApiClient" src/ tests/`
Expected output: at least `src/index.ts`, `tests/setup.ts`. Note any other callsites.

- [ ] **Step 2: Replace `src/api/client.ts` with parameterized version**

```ts
import type { TokenManager } from "../auth/token-manager";
import { WeComApiError } from "../errors";
import type { WeComBaseResponse } from "./types";

export type HttpFetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface ApiClientOptions {
  baseUrl: string;
}

export interface ApiClient {
  post<T>(endpoint: string, body: unknown): Promise<T>;
}

export function createApiClient(
  tokenManager: TokenManager,
  options: ApiClientOptions,
  fetchFn: HttpFetchFn = globalThis.fetch,
): ApiClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");

  async function doPost<T>(endpoint: string, body: unknown): Promise<T> {
    const token = await tokenManager.getToken();
    const url = `${baseUrl}/${endpoint}?access_token=${token}`;

    const resp = await fetchFn(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    } as RequestInit);

    const data = (await resp.json()) as WeComBaseResponse & T;

    if (data.errcode !== 0) {
      throw new WeComApiError(data.errcode, data.errmsg);
    }

    return data as T;
  }

  return {
    async post<T>(endpoint: string, body: unknown): Promise<T> {
      try {
        return await doPost<T>(endpoint, body);
      } catch (err) {
        if (err instanceof WeComApiError && err.isTokenExpired) {
          tokenManager.invalidate();
          return doPost<T>(endpoint, body);
        }
        throw err;
      }
    },
  };
}

export const DRIVE_BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin/wedrive";
export const APPROVAL_BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin/oa";
export const CONTACT_BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin";
```

The trailing-slash `replace` makes `${baseUrl}/${endpoint}` safe when an endpoint contains multi-level paths like `approval/create_template`.

- [ ] **Step 3: Update `src/index.ts` to pass `baseUrl`**

Change line 6 and 16:

```ts
import { createApiClient, DRIVE_BASE_URL } from "./api/client";
// ...
const apiClient = createApiClient(tokenManager, { baseUrl: DRIVE_BASE_URL });
```

- [ ] **Step 4: Update `tests/setup.ts` to pass `baseUrl`**

Change line 4 and 13:

```ts
import { createApiClient, DRIVE_BASE_URL } from "../src/api/client";
// ...
export const apiClient = createApiClient(tokenManager, { baseUrl: DRIVE_BASE_URL });
```

- [ ] **Step 5: Update any other callers found in Step 1**

Apply the same `{ baseUrl: DRIVE_BASE_URL }` argument.

- [ ] **Step 6: Verify**

Run: `bun run typecheck && bun test`
Expected: all green. If a caller was missed, the type error will point at it — fix and re-run.

- [ ] **Step 7: Commit**

```bash
git add src/api/client.ts src/index.ts tests/setup.ts
git commit -m "refactor(api): parameterize client baseUrl"
```

---

## Task 3: Move drive code into `src/modules/drive/`

Large but mechanical step. Use `git mv` to preserve history. The tool registration entry point is refactored to a per-module `register.ts`, and the test tree is reorganized into `tests/integration/modules/drive/`.

**Files:**
- Move: `src/api/{space,file,permission}.ts` → `src/modules/drive/api/`
- Split: `src/api/types.ts` → shared stays, drive-specific moves
- Move: `src/tools/{space,file,permission}-tools.ts` → `src/modules/drive/tools/`
- Move: `src/resources/drive-resources.ts` → `src/modules/drive/resources.ts`
- Move: `src/prompts/drive-prompts.ts` → `src/modules/drive/prompts.ts`
- Delete: `src/tools/register.ts`, `src/resources/register.ts`, `src/prompts/register.ts` (replaced by per-module `register.ts`)
- Create: `src/modules/drive/register.ts`
- Modify: `src/index.ts`
- Move: `tests/api/*` → `tests/integration/modules/drive/api/*`
- Move: `tests/tools/*` → `tests/integration/modules/drive/tools/*`
- Move: `tests/auth/*` → `tests/integration/auth/*` (shared infra tests stay in integration for now)
- Move: `tests/{config,errors}.test.ts` → `tests/unit/` (pure unit tests)
- Modify: `tests/setup.ts` imports

- [ ] **Step 1: Create new directory skeleton**

```bash
mkdir -p src/modules/drive/api src/modules/drive/tools
mkdir -p tests/integration/modules/drive/api tests/integration/modules/drive/tools
mkdir -p tests/integration/auth tests/unit
```

- [ ] **Step 2: Git-move drive source files**

```bash
git mv src/api/space.ts src/modules/drive/api/space.ts
git mv src/api/file.ts src/modules/drive/api/file.ts
git mv src/api/permission.ts src/modules/drive/api/permission.ts
git mv src/tools/space-tools.ts src/modules/drive/tools/space-tools.ts
git mv src/tools/file-tools.ts src/modules/drive/tools/file-tools.ts
git mv src/tools/permission-tools.ts src/modules/drive/tools/permission-tools.ts
git mv src/resources/drive-resources.ts src/modules/drive/resources.ts
git mv src/prompts/drive-prompts.ts src/modules/drive/prompts.ts
```

- [ ] **Step 3: Split `src/api/types.ts`**

Move everything **after** the `// --- Auth ---` section (i.e. the `GetTokenResponse` interface stays in `src/api/types.ts` alongside `WeComBaseResponse`) into `src/modules/drive/api/types.ts`. The new file starts with:

```ts
// WeCom Drive module types
import type { WeComBaseResponse } from "../../../api/types";

// --- Space ---
// ...(paste from Space through end of file, preserving every interface)
```

Trim `src/api/types.ts` down to only the common block:

```ts
// Shared WeCom API types

export interface WeComBaseResponse {
  errcode: number;
  errmsg: string;
}

export interface GetTokenResponse extends WeComBaseResponse {
  access_token: string;
  expires_in: number;
}
```

- [ ] **Step 4: Fix drive module internal imports**

Each file moved into `src/modules/drive/` currently imports from `./client`, `./types`, `../api/space`, etc. Update them:

- `src/modules/drive/api/space.ts`, `file.ts`, `permission.ts`:
  - `import type { ApiClient } from "./client";` → `import type { ApiClient } from "../../../api/client";`
  - `from "./types"` → `from "./types"` (stays — types is sibling in new location)
- `src/modules/drive/tools/*.ts`:
  - `from "../api/space"` → `from "../api/space"` (still sibling)
  - `from "../errors"` → `from "../../../errors"`
- `src/modules/drive/resources.ts`:
  - `from "../api/space"` → `from "./api/space"`
  - `from "../api/file"` → `from "./api/file"`
- `src/modules/drive/prompts.ts`:
  - no API imports; likely only MCP SDK import stays

Run: `bun run typecheck` after this step — expect many "Cannot find module" errors; fix each until clean.

- [ ] **Step 5: Create `src/modules/drive/register.ts`**

```ts
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { TokenManager } from "../../auth/token-manager";
import { createApiClient, DRIVE_BASE_URL } from "../../api/client";
import { createSpaceApi } from "./api/space";
import { createFileApi } from "./api/file";
import { createPermissionApi } from "./api/permission";
import { registerSpaceTools } from "./tools/space-tools";
import { registerFileTools } from "./tools/file-tools";
import { registerPermissionTools } from "./tools/permission-tools";
import { registerDriveResources } from "./resources";
import { registerDrivePrompts } from "./prompts";

export interface DriveModuleOptions {
  adminUserid?: string;
}

export function registerDrive(
  server: McpServer,
  tokenManager: TokenManager,
  options: DriveModuleOptions = {},
): void {
  const client = createApiClient(tokenManager, { baseUrl: DRIVE_BASE_URL });
  const spaceApi = createSpaceApi(client);
  const fileApi = createFileApi(client);
  const permissionApi = createPermissionApi(client);

  registerSpaceTools(server, spaceApi, options.adminUserid);
  registerFileTools(server, fileApi);
  registerPermissionTools(server, permissionApi);
  registerDriveResources(server, spaceApi, fileApi);
  registerDrivePrompts(server);
}
```

- [ ] **Step 6: Delete old register shims**

```bash
git rm src/tools/register.ts src/resources/register.ts src/prompts/register.ts
rmdir src/tools src/resources src/prompts 2>/dev/null || true
```

- [ ] **Step 7: Rewrite `src/index.ts`**

```ts
#!/usr/bin/env bun
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config";
import { createTokenManager } from "./auth/token-manager";
import { registerDrive } from "./modules/drive/register";

const config = loadConfig();
const tokenManager = createTokenManager(config);

const server = new McpServer({
  name: "wecom-mcp",
  version: "0.2.0",
});

registerDrive(server, tokenManager, { adminUserid: config.adminUserid });

const transport = new StdioServerTransport();
await server.connect(transport);
```

- [ ] **Step 8: Move and rewire tests**

```bash
git mv tests/api/space.test.ts tests/integration/modules/drive/api/space.test.ts
git mv tests/api/file.test.ts tests/integration/modules/drive/api/file.test.ts
git mv tests/api/permission.test.ts tests/integration/modules/drive/api/permission.test.ts
git mv tests/tools/space-tools.test.ts tests/integration/modules/drive/tools/space-tools.test.ts
git mv tests/tools/file-tools.test.ts tests/integration/modules/drive/tools/file-tools.test.ts
git mv tests/auth tests/integration/auth
git mv tests/config.test.ts tests/unit/config.test.ts
git mv tests/errors.test.ts tests/unit/errors.test.ts
rmdir tests/api tests/tools 2>/dev/null || true
```

- [ ] **Step 9: Fix test imports**

Each moved test file now lives deeper. Replace `from "../../src/..."` etc. with the correct depth. For files under `tests/integration/modules/drive/api/`:
- `from "../../src/api/space"` → `from "../../../../../src/modules/drive/api/space"`
- `from "../setup"` → `from "../../../../setup"`

For `tests/unit/config.test.ts` and `tests/unit/errors.test.ts`:
- `from "../src/config"` → `from "../../src/config"`
- `from "../src/errors"` → `from "../../src/errors"`

`tests/setup.ts` itself needs:

```ts
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { loadConfig } from "../src/config";
import { createTokenManager } from "../src/auth/token-manager";
import { createApiClient, DRIVE_BASE_URL } from "../src/api/client";
import { createSpaceApi } from "../src/modules/drive/api/space";
import { createFileApi } from "../src/modules/drive/api/file";
import { createPermissionApi } from "../src/modules/drive/api/permission";

const config = loadConfig();
export const ADMIN_USERID = process.env.WECOM_ADMIN_USERID!;

export const tokenManager = createTokenManager(config);
export const driveClient = createApiClient(tokenManager, { baseUrl: DRIVE_BASE_URL });
export const spaceApi = createSpaceApi(driveClient);
export const fileApi = createFileApi(driveClient);
export const permissionApi = createPermissionApi(driveClient);

// Back-compat alias so existing drive tests don't need to change the name
export const apiClient = driveClient;

export async function callTool(server: McpServer, name: string, args: Record<string, unknown>) {
  const tools = (server as unknown as { _registeredTools: Record<string, { handler: Function }> })
    ._registeredTools;
  const tool = tools[name];
  if (!tool) throw new Error(`Tool ${name} not registered`);
  return tool.handler(args, {});
}
```

- [ ] **Step 10: Verify typecheck + tests**

Run: `bun run typecheck`
Expected: zero errors. Fix any import paths until clean.

Run: `bun test`
Expected: all previously-passing tests still pass. The only code that moved; no logic changed.

- [ ] **Step 11: Commit**

```bash
git add -A
git commit -m "refactor: move drive code to modules/drive"
```

---

## Task 4: Rename drive tool names to `drive_*` prefix

All 21 drive tools currently start with `wecom_`. Rename them to `drive_` so the prefix reflects the module. This is a **breaking change** — kept as an isolated commit so it can be reverted independently.

**Files:**
- Modify: `src/modules/drive/tools/space-tools.ts`
- Modify: `src/modules/drive/tools/file-tools.ts`
- Modify: `src/modules/drive/tools/permission-tools.ts`
- Modify: any test file that calls `callTool(server, "wecom_...", ...)`

**Rename map (21 tools):**

| Old | New |
|---|---|
| `wecom_space_create` | `drive_create_space` |
| `wecom_space_info` | `drive_get_space_info` |
| `wecom_space_rename` | `drive_rename_space` |
| `wecom_space_dismiss` | `drive_dismiss_space` |
| `wecom_space_acl_add` | `drive_add_space_acl` |
| `wecom_space_acl_del` | `drive_delete_space_acl` |
| `wecom_space_setting` | `drive_update_space_setting` |
| `wecom_space_share` | `drive_share_space` |
| `wecom_file_list` | `drive_list_files` |
| `wecom_file_info` | `drive_get_file_info` |
| `wecom_file_create` | `drive_create_file` |
| `wecom_file_rename` | `drive_rename_file` |
| `wecom_file_move` | `drive_move_file` |
| `wecom_file_delete` | `drive_delete_file` |
| `wecom_file_download` | `drive_download_file` |
| `wecom_file_upload` | `drive_upload_file` |
| `wecom_file_acl_add` | `drive_add_file_acl` |
| `wecom_file_acl_del` | `drive_delete_file_acl` |
| `wecom_file_setting` | `drive_update_file_setting` |
| `wecom_file_share` | `drive_share_file` |
| `wecom_file_permission` | `drive_get_file_permission` |

- [ ] **Step 1: Rename in drive tool source files**

In each of the three `src/modules/drive/tools/*.ts` files, replace every `"wecom_` with `"drive_` in the `server.registerTool(...)` calls. Use Edit with `replace_all` per file.

- [ ] **Step 2: Find test callsites referencing old names**

Run: `grep -rn '"wecom_' tests/`
Expected: matches only inside `tests/integration/modules/drive/tools/`. Note every file.

- [ ] **Step 3: Rename in test files**

In each matched test file, replace `"wecom_` with `"drive_` (replace_all). Same literal, same semantics — only the tool name string changes.

- [ ] **Step 4: Verify**

Run: `bun run typecheck && bun test`
Expected: all green. If a test still references an old name, the failure will point at the specific test name.

- [ ] **Step 5: Commit**

```bash
git add src/modules/drive/tools tests/integration/modules/drive
git commit -m "refactor(tools): rename drive tools with drive_ prefix"
```

---

## Task 5: Split unit/integration test scripts

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Update `package.json` scripts**

```json
"scripts": {
  "start": "bun run src/index.ts",
  "dev": "bun --watch src/index.ts",
  "test": "bun test tests/unit",
  "test:integration": "bun test tests/integration",
  "test:all": "bun test",
  "typecheck": "tsc --noEmit"
}
```

- [ ] **Step 2: Verify**

Run: `bun test`
Expected: runs only `tests/unit` (`config.test.ts`, `errors.test.ts`). Both pass. Fast.

Run: `bun test:integration`
Expected: all drive integration tests pass (same set as before the split).

Run: `bun test:all`
Expected: everything runs.

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "test: split unit and integration test dirs"
```

---

## Task 6: Contact module (3 read-only tools)

Add `src/modules/contact/` end-to-end. TDD order: types → api → tools → register → wire into `index.ts` → integration tests.

**Files:**
- Create: `src/modules/contact/api/types.ts`
- Create: `src/modules/contact/api/department.ts`
- Create: `src/modules/contact/api/user.ts`
- Create: `src/modules/contact/tools/contact-tools.ts`
- Create: `src/modules/contact/register.ts`
- Create: `tests/integration/modules/contact/department.test.ts`
- Create: `tests/integration/modules/contact/user.test.ts`
- Modify: `src/index.ts`
- Modify: `tests/setup.ts` (add shared contact client/api)

- [ ] **Step 1: Write `src/modules/contact/api/types.ts`**

```ts
import type { WeComBaseResponse } from "../../../api/types";

export interface Department {
  id: number;
  name: string;
  name_en?: string;
  parentid: number;
  order?: number;
}

export interface DepartmentListRequest {
  id?: number;
}

export interface DepartmentListResponse extends WeComBaseResponse {
  department: Department[];
}

export interface SimpleUser {
  userid: string;
  name: string;
  department: number[];
  open_userid?: string;
}

export interface DepartmentSimpleListRequest {
  department_id: number;
  fetch_child?: 0 | 1;
}

export interface DepartmentSimpleListResponse extends WeComBaseResponse {
  userlist: SimpleUser[];
}

export interface UserGetRequest {
  userid: string;
}

export interface UserDetail extends SimpleUser {
  position?: string;
  mobile?: string;
  gender?: string;
  email?: string;
  biz_mail?: string;
  avatar?: string;
  thumb_avatar?: string;
  telephone?: string;
  alias?: string;
  status?: number;
  enable?: number;
  is_leader_in_dept?: number[];
  direct_leader?: string[];
  main_department?: number;
}

export interface UserGetResponse extends WeComBaseResponse, UserDetail {}
```

- [ ] **Step 2: Write `src/modules/contact/api/department.ts`**

```ts
import type { ApiClient } from "../../../api/client";
import type {
  DepartmentListRequest,
  DepartmentListResponse,
} from "./types";

export interface DepartmentApi {
  list(params: DepartmentListRequest): Promise<DepartmentListResponse>;
}

export function createDepartmentApi(client: ApiClient): DepartmentApi {
  return {
    list: (params) => {
      // department/list uses GET query params in WeCom, but our ApiClient
      // only exposes POST. WeCom accepts the id via POST body as well per
      // the 2024+ API docs; if that fails at integration time, fall back
      // to adding a GET variant to ApiClient.
      return client.post("department/list", params);
    },
  };
}
```

- [ ] **Step 3: Write `src/modules/contact/api/user.ts`**

```ts
import type { ApiClient } from "../../../api/client";
import type {
  DepartmentSimpleListRequest,
  DepartmentSimpleListResponse,
  UserGetRequest,
  UserGetResponse,
} from "./types";

export interface UserApi {
  listByDepartment(params: DepartmentSimpleListRequest): Promise<DepartmentSimpleListResponse>;
  get(params: UserGetRequest): Promise<UserGetResponse>;
}

export function createUserApi(client: ApiClient): UserApi {
  return {
    listByDepartment: (params) => client.post("user/simplelist", params),
    get: (params) => client.post("user/get", params),
  };
}
```

> **Note on GET vs POST:** WeCom's contact endpoints (`user/get`, `user/simplelist`, `department/list`) are documented as GET. Our `ApiClient.post` sends a POST with JSON body plus `access_token` query param. WeCom in practice tolerates POST for these endpoints on most tenants. If integration tests in Step 8 fail with errcode 60011/60020 or similar, add a `get<T>(endpoint, query)` method to `ApiClient` and route contact calls through it. Keep this branch narrow — don't generalize prematurely.

- [ ] **Step 4: Write `src/modules/contact/tools/contact-tools.ts`**

```ts
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DepartmentApi } from "../api/department";
import type { UserApi } from "../api/user";
import { wrapToolHandler } from "../../../errors";

export function registerContactTools(
  server: McpServer,
  departmentApi: DepartmentApi,
  userApi: UserApi,
): void {
  server.registerTool("contact_list_department", {
    description: "List WeCom departments. Pass an id to get that department and its subtree; omit for the full tree.",
    inputSchema: {
      id: z.number().optional().describe("Department ID (omit for root)"),
    },
  }, wrapToolHandler((args) => departmentApi.list(args)));

  server.registerTool("contact_list_department_users", {
    description: "List userids and names in a department. Use fetch_child=1 to include sub-departments recursively.",
    inputSchema: {
      department_id: z.number().describe("Department ID"),
      fetch_child: z.union([z.literal(0), z.literal(1)]).optional().describe("1=recurse into sub-departments"),
    },
  }, wrapToolHandler((args) => userApi.listByDepartment(args)));

  server.registerTool("contact_get_user", {
    description: "Get detailed information for a WeCom user by userid.",
    inputSchema: {
      userid: z.string().describe("WeCom userid"),
    },
  }, wrapToolHandler((args) => userApi.get(args)));
}
```

- [ ] **Step 5: Write `src/modules/contact/register.ts`**

```ts
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { TokenManager } from "../../auth/token-manager";
import { createApiClient, CONTACT_BASE_URL } from "../../api/client";
import { createDepartmentApi } from "./api/department";
import { createUserApi } from "./api/user";
import { registerContactTools } from "./tools/contact-tools";

export function registerContact(
  server: McpServer,
  tokenManager: TokenManager,
): void {
  const client = createApiClient(tokenManager, { baseUrl: CONTACT_BASE_URL });
  const departmentApi = createDepartmentApi(client);
  const userApi = createUserApi(client);
  registerContactTools(server, departmentApi, userApi);
}
```

- [ ] **Step 6: Wire contact into `src/index.ts`**

```ts
import { registerContact } from "./modules/contact/register";
// ...
registerDrive(server, tokenManager, { adminUserid: config.adminUserid });
registerContact(server, tokenManager);
```

- [ ] **Step 7: Add shared contact instances to `tests/setup.ts`**

Append:

```ts
import { CONTACT_BASE_URL } from "../src/api/client";
import { createDepartmentApi } from "../src/modules/contact/api/department";
import { createUserApi } from "../src/modules/contact/api/user";

export const contactClient = createApiClient(tokenManager, { baseUrl: CONTACT_BASE_URL });
export const departmentApi = createDepartmentApi(contactClient);
export const userApi = createUserApi(contactClient);

export const TEST_USERID = process.env.TEST_USERID!;
export const TEST_DEPARTMENT_ID = Number(process.env.TEST_DEPARTMENT_ID ?? "1");
```

(The `createApiClient` import is already present from earlier setup.)

- [ ] **Step 8: Write `tests/integration/modules/contact/department.test.ts`**

```ts
import { describe, it, expect } from "bun:test";
import { departmentApi, TEST_DEPARTMENT_ID } from "../../../setup";

describe("contact departmentApi.list", () => {
  it("lists departments from the root", async () => {
    const res = await departmentApi.list({});
    expect(res.errcode).toBe(0);
    expect(Array.isArray(res.department)).toBe(true);
    expect(res.department.length).toBeGreaterThan(0);
  });

  it("lists a specific department subtree", async () => {
    const res = await departmentApi.list({ id: TEST_DEPARTMENT_ID });
    expect(res.errcode).toBe(0);
    const ids = res.department.map((d) => d.id);
    expect(ids).toContain(TEST_DEPARTMENT_ID);
  });
});
```

- [ ] **Step 9: Write `tests/integration/modules/contact/user.test.ts`**

```ts
import { describe, it, expect } from "bun:test";
import { userApi, TEST_USERID, TEST_DEPARTMENT_ID } from "../../../setup";

describe("contact userApi", () => {
  it("lists users in the test department and finds TEST_USERID", async () => {
    const res = await userApi.listByDepartment({
      department_id: TEST_DEPARTMENT_ID,
      fetch_child: 1,
    });
    expect(res.errcode).toBe(0);
    const userids = res.userlist.map((u) => u.userid);
    expect(userids).toContain(TEST_USERID);
  });

  it("gets TEST_USERID details", async () => {
    const res = await userApi.get({ userid: TEST_USERID });
    expect(res.errcode).toBe(0);
    expect(res.userid).toBe(TEST_USERID);
    expect(typeof res.name).toBe("string");
    expect(res.name.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 10: Run the new integration tests**

Run: `bun test:integration tests/integration/modules/contact`
Expected: 4 tests pass. If you hit `60011` / permission errors, check that the self-built app has "通讯录同步" (or "通讯录读取") enabled for the same `WECOM_CORP_SECRET`.
If you hit errors pointing at GET vs POST, implement the fallback noted in Step 3.

Then: `bun run typecheck && bun test:all`
Expected: all green (drive + contact).

- [ ] **Step 11: Commit**

```bash
git add src/modules/contact src/index.ts tests/setup.ts tests/integration/modules/contact
git commit -m "feat(contact): add contact module with 3 read-only tools"
```

---

## Task 7: Approval types & schemas (unit-test only, no API calls)

Lay down `src/modules/approval/api/types.ts` with the zod schemas and TypeScript types, plus a unit test verifying the discriminated union behavior for `apply_data.contents`.

**Files:**
- Create: `src/modules/approval/api/types.ts`
- Create: `tests/unit/modules/approval/apply-data-schema.test.ts`

- [ ] **Step 1: Write the failing unit test first**

Create `tests/unit/modules/approval/apply-data-schema.test.ts`:

```ts
import { describe, it, expect } from "bun:test";
import {
  ApplyDataContentSchema,
  ApplyEventRequestSchema,
} from "../../../../src/modules/approval/api/types";

describe("ApplyDataContentSchema discriminated union", () => {
  it("accepts a Text control", () => {
    const parsed = ApplyDataContentSchema.parse({
      control: "Text",
      id: "Text-123",
      title: [{ text: "姓名", lang: "zh_CN" }],
      value: { text: "张三" },
    });
    expect(parsed.control).toBe("Text");
  });

  it("accepts a Number control with a numeric new_number", () => {
    const parsed = ApplyDataContentSchema.parse({
      control: "Number",
      id: "Number-1",
      title: [{ text: "金额", lang: "zh_CN" }],
      value: { new_number: "100" },
    });
    expect(parsed.control).toBe("Number");
  });

  it("accepts a Date control", () => {
    const parsed = ApplyDataContentSchema.parse({
      control: "Date",
      id: "Date-1",
      title: [{ text: "日期", lang: "zh_CN" }],
      value: { date: { type: "day", s_timestamp: "1700000000" } },
    });
    expect(parsed.control).toBe("Date");
  });

  it("accepts a Selector control", () => {
    const parsed = ApplyDataContentSchema.parse({
      control: "Selector",
      id: "Selector-1",
      title: [{ text: "类型", lang: "zh_CN" }],
      value: {
        selector: {
          type: "single",
          options: [{ key: "opt1", value: [{ text: "选项1", lang: "zh_CN" }] }],
        },
      },
    });
    expect(parsed.control).toBe("Selector");
  });

  it("passes through unknown control types", () => {
    const parsed = ApplyDataContentSchema.parse({
      control: "Attendance",
      id: "Attendance-1",
      title: [{ text: "考勤", lang: "zh_CN" }],
      value: { some_custom: { nested: "structure" } },
    });
    expect(parsed.control).toBe("Attendance");
  });

  it("rejects a content object missing control", () => {
    expect(() =>
      ApplyDataContentSchema.parse({ id: "x", value: {} }),
    ).toThrow();
  });
});

describe("ApplyEventRequestSchema", () => {
  it("accepts a minimal valid request", () => {
    const parsed = ApplyEventRequestSchema.parse({
      creator_userid: "zhangsan",
      template_id: "tpl_123",
      use_template_approver: 0,
      approver: [{ attr: 2, userid: ["zhangsan"] }],
      apply_data: {
        contents: [
          {
            control: "Text",
            id: "Text-1",
            title: [{ text: "事由", lang: "zh_CN" }],
            value: { text: "测试" },
          },
        ],
      },
      summary_list: [
        { summary_info: [{ text: "测试摘要", lang: "zh_CN" }] },
      ],
    });
    expect(parsed.template_id).toBe("tpl_123");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun test tests/unit/modules/approval/apply-data-schema.test.ts`
Expected: FAIL with "Cannot find module" (types.ts does not exist yet).

- [ ] **Step 3: Write `src/modules/approval/api/types.ts`**

```ts
import { z } from "zod";
import type { WeComBaseResponse } from "../../../api/types";

// ---------- Shared ----------

export const LangTextSchema = z.object({
  text: z.string(),
  lang: z.string(),
});
export type LangText = z.infer<typeof LangTextSchema>;

// ---------- Discriminated union: apply_data.contents[].control ----------

const ContentBase = {
  id: z.string(),
  title: z.array(LangTextSchema),
};

const TextContent = z.object({
  ...ContentBase,
  control: z.literal("Text"),
  value: z.object({ text: z.string() }),
});

const TextareaContent = z.object({
  ...ContentBase,
  control: z.literal("Textarea"),
  value: z.object({ text: z.string() }),
});

const NumberContent = z.object({
  ...ContentBase,
  control: z.literal("Number"),
  value: z.object({ new_number: z.string() }),
});

const DateContent = z.object({
  ...ContentBase,
  control: z.literal("Date"),
  value: z.object({
    date: z.object({
      type: z.enum(["day", "hour"]),
      s_timestamp: z.string(),
      e_timestamp: z.string().optional(),
    }),
  }),
});

const SelectorContent = z.object({
  ...ContentBase,
  control: z.literal("Selector"),
  value: z.object({
    selector: z.object({
      type: z.enum(["single", "multi"]),
      options: z.array(
        z.object({
          key: z.string(),
          value: z.array(LangTextSchema),
        }),
      ),
    }),
  }),
});

const MoneyContent = z.object({
  ...ContentBase,
  control: z.literal("Money"),
  value: z.object({ new_money: z.string() }),
});

const ContactContent = z.object({
  ...ContentBase,
  control: z.literal("Contact"),
  value: z.object({
    members: z
      .array(z.object({ userid: z.string(), name: z.string().optional() }))
      .optional(),
    departments: z
      .array(z.object({ openapi_id: z.string(), name: z.string().optional() }))
      .optional(),
  }),
});

// Fallback: any control type not modeled above. Keeps `control` string
// accessible while allowing arbitrary `value` shapes. Tool callers are
// responsible for matching WeCom's documentation for that control type.
const PassthroughContent = z
  .object({
    control: z.string(),
    id: z.string(),
    title: z.array(LangTextSchema),
    value: z.record(z.unknown()),
  })
  .passthrough();

// Strong types take precedence via z.union ordering. Unknown control
// strings fall through to PassthroughContent.
export const ApplyDataContentSchema = z.union([
  TextContent,
  TextareaContent,
  NumberContent,
  DateContent,
  SelectorContent,
  MoneyContent,
  ContactContent,
  PassthroughContent,
]);
export type ApplyDataContent = z.infer<typeof ApplyDataContentSchema>;

// ---------- apply_event ----------

export const ApproverSchema = z.object({
  attr: z.union([z.literal(1), z.literal(2)]).describe("1=parallel 2=sequential"),
  userid: z.array(z.string()),
});

export const ApplyEventRequestSchema = z.object({
  creator_userid: z.string(),
  template_id: z.string(),
  use_template_approver: z.union([z.literal(0), z.literal(1)]),
  choose_department: z.number().optional(),
  approver: z.array(ApproverSchema),
  notifyer: z.array(z.string()).optional(),
  notify_type: z.union([z.literal(1), z.literal(2)]).optional(),
  apply_data: z.object({
    contents: z.array(ApplyDataContentSchema),
  }),
  summary_list: z.array(
    z.object({
      summary_info: z.array(LangTextSchema),
    }),
  ),
});
export type ApplyEventRequest = z.infer<typeof ApplyEventRequestSchema>;

export interface ApplyEventResponse extends WeComBaseResponse {
  sp_no: string;
}

// ---------- get_approval_detail ----------

export interface ApprovalDetailInfo {
  sp_no: string;
  sp_name: string;
  sp_status: number;
  template_id: string;
  apply_time: number;
  apply_user_info: {
    userid: string;
    partyid: string;
    name: string;
    avatar: string;
  };
  sp_record: Array<{
    sp_status: number;
    approverattr: number;
    details: Array<{
      approver: { userid: string };
      speech: string;
      sp_status: number;
      sptime: number;
      media_id: string[];
    }>;
  }>;
  notifyer: Array<{ userid: string }>;
  apply_data: { contents: ApplyDataContent[] };
  comments: unknown[];
}

export interface GetApprovalDetailRequest {
  sp_no: string;
}

export interface GetApprovalDetailResponse extends WeComBaseResponse {
  info: ApprovalDetailInfo;
}

// ---------- get_approval_info ----------

export interface GetApprovalInfoRequest {
  starttime: string;
  endtime: string;
  cursor?: number;
  size?: number;
  filters?: Array<{ key: string; value: string }>;
}

export interface GetApprovalInfoResponse extends WeComBaseResponse {
  sp_no_list: string[];
  next_cursor?: number;
}

export const GetApprovalInfoRequestSchema = z.object({
  starttime: z.string().describe("Unix timestamp (seconds) as string, start of range"),
  endtime: z.string().describe("Unix timestamp (seconds) as string, end of range"),
  cursor: z.number().optional(),
  size: z.number().optional(),
  filters: z.array(z.object({ key: z.string(), value: z.string() })).optional(),
});

export const GetApprovalDetailRequestSchema = z.object({
  sp_no: z.string().describe("Approval instance id"),
});

// ---------- Templates ----------

export interface ControlDefinition {
  property: {
    control: string;
    id: string;
    title: LangText[];
    placeholder?: LangText[];
    require: number;
    un_print: number;
  };
  config?: Record<string, unknown>;
}

export interface TemplateContent {
  controls: ControlDefinition[];
}

export interface TemplateDetail extends WeComBaseResponse {
  template_names: LangText[];
  template_content: TemplateContent;
  vacation_list?: unknown;
}

export interface GetTemplateDetailRequest {
  template_id: string;
}

export const GetTemplateDetailRequestSchema = z.object({
  template_id: z.string().describe("Approval template id"),
});

// Create/update template — loosely typed: WeCom's schema is large and
// varies by control type. Pass-through with basic required fields.
export const CreateTemplateRequestSchema = z.object({
  template_name: z.array(LangTextSchema),
  template_content: z.object({
    controls: z.array(
      z.object({
        property: z
          .object({
            control: z.string(),
            id: z.string(),
            title: z.array(LangTextSchema),
            placeholder: z.array(LangTextSchema).optional(),
            require: z.union([z.literal(0), z.literal(1)]),
            un_print: z.union([z.literal(0), z.literal(1)]),
          })
          .passthrough(),
        config: z.record(z.unknown()).optional(),
      }),
    ),
  }),
});
export type CreateTemplateRequest = z.infer<typeof CreateTemplateRequestSchema>;

export interface CreateTemplateResponse extends WeComBaseResponse {
  template_id: string;
}

export const UpdateTemplateRequestSchema = CreateTemplateRequestSchema.extend({
  template_id: z.string(),
});
export type UpdateTemplateRequest = z.infer<typeof UpdateTemplateRequestSchema>;
```

- [ ] **Step 4: Run unit test to verify it passes**

Run: `bun test tests/unit/modules/approval/apply-data-schema.test.ts`
Expected: all 7 tests PASS.

- [ ] **Step 5: Verify whole test suite**

Run: `bun run typecheck && bun test:all`
Expected: green.

- [ ] **Step 6: Commit**

```bash
git add src/modules/approval/api/types.ts tests/unit/modules/approval/apply-data-schema.test.ts
git commit -m "feat(approval): add types and schemas"
```

---

## Task 8: Approval read-only tools (detail/info/template_detail)

Three tools that make real WeCom API calls but don't mutate state.

**Files:**
- Create: `src/modules/approval/api/approval.ts`
- Create: `src/modules/approval/api/template.ts`
- Create: `src/modules/approval/tools/approval-tools.ts`
- Create: `src/modules/approval/tools/template-tools.ts`
- Create: `src/modules/approval/register.ts`
- Modify: `src/index.ts`
- Modify: `tests/setup.ts`
- Create: `tests/integration/modules/approval/template.test.ts`
- Create: `tests/integration/modules/approval/approval-info.test.ts`

- [ ] **Step 1: Write `src/modules/approval/api/approval.ts`**

```ts
import type { ApiClient } from "../../../api/client";
import type {
  ApplyEventRequest,
  ApplyEventResponse,
  GetApprovalDetailRequest,
  GetApprovalDetailResponse,
  GetApprovalInfoRequest,
  GetApprovalInfoResponse,
} from "./types";

export interface ApprovalApi {
  applyEvent(params: ApplyEventRequest): Promise<ApplyEventResponse>;
  getDetail(params: GetApprovalDetailRequest): Promise<GetApprovalDetailResponse>;
  getInfo(params: GetApprovalInfoRequest): Promise<GetApprovalInfoResponse>;
}

export function createApprovalApi(client: ApiClient): ApprovalApi {
  return {
    applyEvent: (params) => client.post("applyevent", params),
    getDetail: (params) => client.post("getapprovaldetail", params),
    getInfo: (params) => client.post("getapprovalinfo", params),
  };
}
```

- [ ] **Step 2: Write `src/modules/approval/api/template.ts`**

```ts
import type { ApiClient } from "../../../api/client";
import type {
  CreateTemplateRequest,
  CreateTemplateResponse,
  GetTemplateDetailRequest,
  TemplateDetail,
  UpdateTemplateRequest,
} from "./types";
import type { WeComBaseResponse } from "../../../api/types";

export interface TemplateApi {
  getDetail(params: GetTemplateDetailRequest): Promise<TemplateDetail>;
  create(params: CreateTemplateRequest): Promise<CreateTemplateResponse>;
  update(params: UpdateTemplateRequest): Promise<WeComBaseResponse>;
}

export function createTemplateApi(client: ApiClient): TemplateApi {
  return {
    getDetail: (params) => client.post("gettemplatedetail", params),
    create: (params) => client.post("approval/create_template", params),
    update: (params) => client.post("approval/update_template", params),
  };
}
```

- [ ] **Step 3: Write `src/modules/approval/tools/approval-tools.ts`** (read-only subset for this task)

```ts
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ApprovalApi } from "../api/approval";
import { wrapToolHandler } from "../../../errors";
import {
  ApplyEventRequestSchema,
  GetApprovalDetailRequestSchema,
  GetApprovalInfoRequestSchema,
} from "../api/types";

export function registerApprovalTools(server: McpServer, api: ApprovalApi): void {
  server.registerTool("approval_get_detail", {
    description: "Get full details of a WeCom approval instance by sp_no, including status, approvers, and form data.",
    inputSchema: GetApprovalDetailRequestSchema.shape,
  }, wrapToolHandler((args) => api.getDetail(args)));

  server.registerTool("approval_get_info", {
    description: "List approval sp_no values within a time window. starttime and endtime are unix seconds as strings.",
    inputSchema: GetApprovalInfoRequestSchema.shape,
  }, wrapToolHandler((args) => api.getInfo(args)));

  server.registerTool("approval_apply_event", {
    description: "Submit a new WeCom approval application. REQUIRED: call approval_get_template_detail first to learn the template's control schema, then build apply_data.contents matching it.",
    inputSchema: ApplyEventRequestSchema.shape,
  }, wrapToolHandler((args) => api.applyEvent(args)));
}
```

- [ ] **Step 4: Write `src/modules/approval/tools/template-tools.ts`** (read-only subset)

```ts
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { TemplateApi } from "../api/template";
import { wrapToolHandler } from "../../../errors";
import {
  CreateTemplateRequestSchema,
  GetTemplateDetailRequestSchema,
  UpdateTemplateRequestSchema,
} from "../api/types";

export function registerTemplateTools(server: McpServer, api: TemplateApi): void {
  server.registerTool("approval_get_template_detail", {
    description: "Get the full definition of a WeCom approval template, including its control list and metadata.",
    inputSchema: GetTemplateDetailRequestSchema.shape,
  }, wrapToolHandler((args) => api.getDetail(args)));

  server.registerTool("approval_create_template", {
    description: "Create a new WeCom approval template. This is a write operation that cannot be undone via API.",
    inputSchema: CreateTemplateRequestSchema.shape,
    annotations: { destructiveHint: false },
  }, wrapToolHandler((args) => api.create(args)));

  server.registerTool("approval_update_template", {
    description: "Update an existing WeCom approval template. Requires the existing template_id.",
    inputSchema: UpdateTemplateRequestSchema.shape,
  }, wrapToolHandler((args) => api.update(args)));
}
```

- [ ] **Step 5: Write `src/modules/approval/register.ts`**

```ts
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { TokenManager } from "../../auth/token-manager";
import { createApiClient, APPROVAL_BASE_URL } from "../../api/client";
import { createApprovalApi } from "./api/approval";
import { createTemplateApi } from "./api/template";
import { registerApprovalTools } from "./tools/approval-tools";
import { registerTemplateTools } from "./tools/template-tools";

export function registerApproval(
  server: McpServer,
  tokenManager: TokenManager,
): void {
  const client = createApiClient(tokenManager, { baseUrl: APPROVAL_BASE_URL });
  const approvalApi = createApprovalApi(client);
  const templateApi = createTemplateApi(client);
  registerApprovalTools(server, approvalApi);
  registerTemplateTools(server, templateApi);
}
```

- [ ] **Step 6: Wire approval into `src/index.ts`**

```ts
import { registerApproval } from "./modules/approval/register";
// ...
registerDrive(server, tokenManager, { adminUserid: config.adminUserid });
registerContact(server, tokenManager);
registerApproval(server, tokenManager);
```

- [ ] **Step 7: Add shared approval instances to `tests/setup.ts`**

Append:

```ts
import { APPROVAL_BASE_URL } from "../src/api/client";
import { createApprovalApi } from "../src/modules/approval/api/approval";
import { createTemplateApi } from "../src/modules/approval/api/template";

export const approvalClient = createApiClient(tokenManager, { baseUrl: APPROVAL_BASE_URL });
export const approvalApi = createApprovalApi(approvalClient);
export const templateApi = createTemplateApi(approvalClient);

export const TEST_APPROVAL_TEMPLATE_ID = process.env.TEST_APPROVAL_TEMPLATE_ID!;
```

- [ ] **Step 8: Write `tests/integration/modules/approval/template.test.ts`**

```ts
import { describe, it, expect } from "bun:test";
import { templateApi, TEST_APPROVAL_TEMPLATE_ID } from "../../../setup";

describe("approval templateApi.getDetail", () => {
  it("returns controls for the test template", async () => {
    const res = await templateApi.getDetail({
      template_id: TEST_APPROVAL_TEMPLATE_ID,
    });
    expect(res.errcode).toBe(0);
    expect(res.template_names.length).toBeGreaterThan(0);
    expect(res.template_content.controls.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 9: Write `tests/integration/modules/approval/approval-info.test.ts`**

```ts
import { describe, it, expect } from "bun:test";
import { approvalApi } from "../../../setup";

describe("approvalApi.getInfo", () => {
  it("lists approval sp_no values within the last 7 days", async () => {
    const now = Math.floor(Date.now() / 1000);
    const weekAgo = now - 7 * 24 * 3600;
    const res = await approvalApi.getInfo({
      starttime: String(weekAgo),
      endtime: String(now),
      size: 100,
    });
    expect(res.errcode).toBe(0);
    expect(Array.isArray(res.sp_no_list)).toBe(true);
    // empty array is acceptable for a fresh test tenant
  });
});
```

- [ ] **Step 10: Run new integration tests**

Run: `bun test:integration tests/integration/modules/approval`
Expected: 2 tests pass (`template.test.ts` + `approval-info.test.ts`).
If you get a 60011 or similar permission error, confirm the self-built app has the "审批" permission scope.

Run: `bun run typecheck && bun test:all`
Expected: green across the board.

- [ ] **Step 11: Commit**

```bash
git add src/modules/approval src/index.ts tests/setup.ts tests/integration/modules/approval
git commit -m "feat(approval): add read-only tools and template detail"
```

---

## Task 9: Approval apply_event + get_detail closed-loop test

`apply_event` submits a real (self-approved) instance; `get_detail` is tested against the sp_no produced by that submission so the test stays self-contained.

**Files:**
- Create: `tests/integration/modules/approval/apply-event.test.ts`
- Create: `tests/integration/modules/approval/approval-detail.test.ts`

- [ ] **Step 1: Write `tests/integration/modules/approval/apply-event.test.ts`**

```ts
import { describe, it, expect } from "bun:test";
import {
  approvalApi,
  templateApi,
  TEST_USERID,
  TEST_APPROVAL_TEMPLATE_ID,
} from "../../../setup";
import type { ApplyDataContent } from "../../../../src/modules/approval/api/types";

/**
 * Build a minimal apply_data.contents array by walking the template's
 * controls and filling in a placeholder for each control we understand.
 * The [MCP-TEST] template should contain at least one Text and one Textarea
 * control (per the pre-flight setup).
 */
function buildMinimalContents(
  controls: Array<{ property: { control: string; id: string; title: { text: string; lang: string }[]; require: number } }>,
): ApplyDataContent[] {
  return controls
    .filter((c) => c.property.require === 1 || c.property.control === "Text" || c.property.control === "Textarea")
    .map((c) => {
      const base = { id: c.property.id, title: c.property.title };
      switch (c.property.control) {
        case "Text":
          return { ...base, control: "Text" as const, value: { text: "[MCP-TEST] text" } };
        case "Textarea":
          return { ...base, control: "Textarea" as const, value: { text: "[MCP-TEST] textarea body" } };
        case "Number":
          return { ...base, control: "Number" as const, value: { new_number: "1" } };
        case "Money":
          return { ...base, control: "Money" as const, value: { new_money: "1" } };
        default:
          // Unmodeled required control -> skip and let WeCom return error;
          // the test template is expected not to have such a control.
          return null;
      }
    })
    .filter((x): x is ApplyDataContent => x !== null);
}

describe("approvalApi.applyEvent", () => {
  it("submits a self-approved test application and returns sp_no", async () => {
    const tpl = await templateApi.getDetail({
      template_id: TEST_APPROVAL_TEMPLATE_ID,
    });
    expect(tpl.errcode).toBe(0);

    const contents = buildMinimalContents(tpl.template_content.controls);
    expect(contents.length).toBeGreaterThan(0);

    const res = await approvalApi.applyEvent({
      creator_userid: TEST_USERID,
      template_id: TEST_APPROVAL_TEMPLATE_ID,
      use_template_approver: 0,
      approver: [{ attr: 2, userid: [TEST_USERID] }],
      apply_data: { contents },
      summary_list: [
        { summary_info: [{ text: "[MCP-TEST] summary", lang: "zh_CN" }] },
      ],
    });

    expect(res.errcode).toBe(0);
    expect(typeof res.sp_no).toBe("string");
    expect(res.sp_no.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Write `tests/integration/modules/approval/approval-detail.test.ts`**

```ts
import { describe, it, expect, beforeAll } from "bun:test";
import {
  approvalApi,
  templateApi,
  TEST_USERID,
  TEST_APPROVAL_TEMPLATE_ID,
} from "../../../setup";
import type { ApplyDataContent } from "../../../../src/modules/approval/api/types";

describe("approvalApi.getDetail", () => {
  let spNo: string;

  beforeAll(async () => {
    const tpl = await templateApi.getDetail({
      template_id: TEST_APPROVAL_TEMPLATE_ID,
    });

    const contents: ApplyDataContent[] = tpl.template_content.controls
      .filter((c) => c.property.control === "Text" || c.property.control === "Textarea")
      .slice(0, 1)
      .map((c) => ({
        control: "Text" as const,
        id: c.property.id,
        title: c.property.title,
        value: { text: "[MCP-TEST] detail-seed" },
      }));

    const submitted = await approvalApi.applyEvent({
      creator_userid: TEST_USERID,
      template_id: TEST_APPROVAL_TEMPLATE_ID,
      use_template_approver: 0,
      approver: [{ attr: 2, userid: [TEST_USERID] }],
      apply_data: { contents },
      summary_list: [
        { summary_info: [{ text: "[MCP-TEST] detail-seed", lang: "zh_CN" }] },
      ],
    });
    expect(submitted.errcode).toBe(0);
    spNo = submitted.sp_no;
  });

  it("returns the full detail for the freshly-submitted sp_no", async () => {
    const res = await approvalApi.getDetail({ sp_no: spNo });
    expect(res.errcode).toBe(0);
    expect(res.info.sp_no).toBe(spNo);
    expect(res.info.template_id).toBe(TEST_APPROVAL_TEMPLATE_ID);
    expect(res.info.apply_user_info.userid).toBe(TEST_USERID);
  });
});
```

- [ ] **Step 3: Run new tests**

Run: `bun test:integration tests/integration/modules/approval/apply-event.test.ts tests/integration/modules/approval/approval-detail.test.ts`
Expected: 2 tests pass. Two new approval instances will land in `TEST_USERID`'s inbox — that's expected. Drop them from the backend later.

- [ ] **Step 4: Verify the whole suite**

Run: `bun run typecheck && bun test:all`
Expected: green.

- [ ] **Step 5: Commit**

```bash
git add tests/integration/modules/approval/apply-event.test.ts tests/integration/modules/approval/approval-detail.test.ts
git commit -m "test(approval): add apply_event and get_detail closed-loop tests"
```

---

## Task 10: Template create (unit) + update (integration)

`create_template` is tested offline with a mocked `ApiClient` (no backend pollution). `update_template` is tested against the existing `TEST_APPROVAL_TEMPLATE_ID` — each test rewrites the template name to `[MCP-TEST] <timestamp>` so reruns stay idempotent.

**Files:**
- Create: `tests/unit/modules/approval/create-template.test.ts`
- Create: `tests/integration/modules/approval/update-template.test.ts`

- [ ] **Step 1: Write `tests/unit/modules/approval/create-template.test.ts`**

```ts
import { describe, it, expect } from "bun:test";
import { createTemplateApi } from "../../../../src/modules/approval/api/template";
import type { ApiClient } from "../../../../src/api/client";

describe("templateApi.create (mocked)", () => {
  it("sends the expected endpoint and body shape, returns template_id", async () => {
    const calls: Array<{ endpoint: string; body: unknown }> = [];
    const fakeClient: ApiClient = {
      async post<T>(endpoint: string, body: unknown): Promise<T> {
        calls.push({ endpoint, body });
        return { errcode: 0, errmsg: "ok", template_id: "tpl_fake_123" } as unknown as T;
      },
    };

    const api = createTemplateApi(fakeClient);
    const res = await api.create({
      template_name: [{ text: "[MCP-TEST] create", lang: "zh_CN" }],
      template_content: {
        controls: [
          {
            property: {
              control: "Text",
              id: "Text-1",
              title: [{ text: "姓名", lang: "zh_CN" }],
              require: 1,
              un_print: 0,
            },
          },
        ],
      },
    });

    expect(res.template_id).toBe("tpl_fake_123");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.endpoint).toBe("approval/create_template");
    expect((calls[0]!.body as { template_name: unknown }).template_name).toEqual([
      { text: "[MCP-TEST] create", lang: "zh_CN" },
    ]);
  });
});
```

- [ ] **Step 2: Write `tests/integration/modules/approval/update-template.test.ts`**

```ts
import { describe, it, expect } from "bun:test";
import { templateApi, TEST_APPROVAL_TEMPLATE_ID } from "../../../setup";

describe("templateApi.update", () => {
  it("renames the test template and the change is readable via getDetail", async () => {
    const detail = await templateApi.getDetail({
      template_id: TEST_APPROVAL_TEMPLATE_ID,
    });
    expect(detail.errcode).toBe(0);

    const newName = `[MCP-TEST] ${Date.now()}`;
    const updateRes = await templateApi.update({
      template_id: TEST_APPROVAL_TEMPLATE_ID,
      template_name: [{ text: newName, lang: "zh_CN" }],
      template_content: detail.template_content,
    });
    expect(updateRes.errcode).toBe(0);

    const after = await templateApi.getDetail({
      template_id: TEST_APPROVAL_TEMPLATE_ID,
    });
    const zhName = after.template_names.find((n) => n.lang === "zh_CN")?.text;
    expect(zhName).toBe(newName);
  });
});
```

- [ ] **Step 3: Run both tests**

Run: `bun test tests/unit/modules/approval/create-template.test.ts`
Expected: 1 test PASS (no network calls).

Run: `bun test:integration tests/integration/modules/approval/update-template.test.ts`
Expected: 1 test PASS. The `[MCP-TEST]` template's zh_CN name is now the timestamp; this is intentional and idempotent.

Run: `bun run typecheck && bun test:all`
Expected: all green.

- [ ] **Step 4: Commit**

```bash
git add tests/unit/modules/approval/create-template.test.ts tests/integration/modules/approval/update-template.test.ts
git commit -m "test(approval): add template create (mock) and update (live) tests"
```

---

## Task 11: Docs — CLAUDE.md and README

**Files:**
- Modify: `CLAUDE.md`
- Modify: `README.md` (if present; create minimal README if absent)

- [ ] **Step 1: Update `CLAUDE.md` directory structure section**

Replace the existing "目录结构" block with:

```markdown
## 目录结构
- `src/auth/` — token 管理（共享）
- `src/api/client.ts` — 通用 HTTP 客户端，baseUrl 参数化
- `src/config.ts` / `src/errors.ts` — 共享基础设施
- `src/modules/drive/` — 企业微盘模块（api + tools + resources + prompts + register）
- `src/modules/approval/` — 审批模块（api + tools + register）
- `src/modules/contact/` — 通讯录模块（api + tools + register）
- `tests/unit/` — 离线单元测试（schema、errors、config）
- `tests/integration/` — 真实 WeCom API 集成测试（按模块镜像 src/modules）
```

And replace the "常用命令" block with:

```markdown
## 常用命令
- `bun test` — 仅跑离线单元测试（快）
- `bun run test:integration` — 跑真实 API 集成测试（需 .env）
- `bun run test:all` — 全量测试
- `bun run typecheck` — 类型检查
- `bun run start` — 启动 MCP server
```

- [ ] **Step 2: Update README (if present)**

If `README.md` exists, update:
- Title from "WeCom Drive MCP" → "WeCom MCP"
- Description: "An MCP server exposing WeCom enterprise capabilities (drive, approval, contact) to AI assistants."
- Add a "Modules" section listing the three modules and a brief sentence each
- Add an "Environment variables" section listing `WECOM_CORP_ID`, `WECOM_CORP_SECRET`, and (for integration tests) `TEST_USERID`, `TEST_APPROVAL_TEMPLATE_ID`, `TEST_DEPARTMENT_ID`
- Add a "Tool naming" note: "All tools are prefixed with their module name: `drive_*`, `approval_*`, `contact_*`. The previous `wecom_*` prefix was removed in 0.2.0."

If `README.md` does not exist, skip — don't create docs that weren't asked for.

- [ ] **Step 3: Verify**

Run: `bun run typecheck && bun test:all`
Expected: still green (docs-only commit shouldn't break anything, but sanity-check).

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md README.md 2>/dev/null
git commit -m "docs: update for multi-module layout and renamed tools"
```

---

## Completion Check

After all 11 tasks:

- `bun run typecheck` → clean
- `bun test` → unit tests pass (config, errors, apply-data schema, create-template mock)
- `bun test:integration` → all drive tests + 4 contact tests + 5 approval tests pass
- `bun run start` → MCP server starts on stdio without error
- MCP Inspector or Claude Desktop connects and lists:
  - 21 × `drive_*`
  - 6 × `approval_*`
  - 3 × `contact_*`
- Manual end-to-end sanity (optional):
  1. Call `contact_get_user` with `TEST_USERID` → returns your name
  2. Call `approval_get_template_detail` with `TEST_APPROVAL_TEMPLATE_ID` → returns controls
  3. Build `apply_data` by hand and call `approval_apply_event` → get a `sp_no`
  4. Call `approval_get_detail` with that `sp_no` → closed loop confirmed

Finally, clean up the test instances in your WeCom inbox and decide whether to merge the worktree or open a PR via the `finishing-a-development-branch` skill.
