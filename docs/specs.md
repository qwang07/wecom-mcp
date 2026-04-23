# WeCom MCP Server — System Specification

> Target state document. Describes what the system looks like when fully implemented.
> Not a migration plan — implementation order and steps are derived separately.

## §1 Overview

**wecom-mcp** is a Model Context Protocol (MCP) server that enables AI assistants to interact with WeCom (Enterprise WeChat) APIs. It exposes WeCom capabilities as MCP tools, resources, and prompts that LLMs can invoke through the MCP protocol.

### Scope

Four modules, ~79 tools total, single server process:

| Module | Tools | Resources | Status |
|--------|-------|-----------|--------|
| Contact | 3 | 0 | Done |
| Approval | 7 | 2 | Done |
| Drive | 22 | 4 | Done |
| Doc | 47 | 2 | Done |
| **Total** | **79** | **8** | |

### Design Philosophy

- **Pure functional** — Factory functions, dependency injection, composition. No classes except `WeComApiError`.
- **Module isolation** — Modules never import from each other. Shared infrastructure is `src/auth/` and `src/api/client.ts` only.
- **Near-zero state** — MCP server holds no persistent state except where a WeCom API gap makes a stateless design impossible. **Documented exception**: a per-corp registry of top-level resources whose existence is NOT discoverable via any WeCom list-API. Lives under `~/.wecom-mcp/<corp_id>/*.json`, one file per resource type (approval-templates / drive-spaces / doc-documents / doc-forms). Backed by the shared `src/util/resource-cache.ts` factory (§2.9). Registered via MCP Resources so LLMs can enumerate across sessions. Criterion for adding a new cache: the resource is user-addressable by a stable ID, creation returns that ID only once, and WeCom exposes no list endpoint. Sub-resources enumerable through their parent (smartsheet views/fields/records/field_groups via `doc_smartsheet_get_*`, drive files via `drive_list_files`) are NOT cached — they live under their parent's cached ID. Token caching remains the only in-memory state.
- **Type safety** — TypeScript strict mode, zod schemas for all tool inputs, no `any` escapes.
- **WeCom API fidelity** — Parameter names match WeCom API docs exactly (snake_case). Response types extend `WeComBaseResponse`.
- **Single deployment** — All ~79 tools registered in one server process. No module toggle or multi-process split.

---

## §2 Architecture

### §2.1 Module System

Each module lives under `src/modules/<name>/` and follows a uniform structure:

```
src/modules/<name>/
  api/
    types.ts          # Request/response interfaces for this module
    <domain>.ts       # API function factories (one per domain)
  tools/
    <domain>-tools.ts # MCP tool registrations (one per domain)
  resources.ts        # (optional) MCP resource registrations
  prompts.ts          # (optional) MCP prompt registrations
  register.ts         # Module entry point
```

**Entry point contract**: Each module exports a single registration function:

```typescript
function register<Module>(server: McpServer, tokenManager: TokenManager): void
```

Inside `register.ts`, the module:
1. Creates its own `ApiClient` with the module-specific `baseUrl`
2. Creates domain API instances from the client
3. Registers all tools, resources, and prompts

**Isolation rule**: Modules never import from each other. If module A needs data from module B's domain, the LLM makes separate tool calls. Shared infrastructure is limited to:
- `src/auth/token-manager.ts` — token lifecycle
- `src/api/client.ts` — HTTP client factory
- `src/api/types.ts` — `WeComBaseResponse` only
- `src/errors.ts` — error types and MCP formatters

### §2.2 Directory Structure

```
src/
  index.ts                              # Bootstrap: config → tokenManager → register all modules
  config.ts                             # loadConfig() from environment variables
  errors.ts                             # WeComApiError, formatMcpError, formatMcpResult,
                                        #   wrapToolHandler, WECOM_ERROR_CATALOG
  auth/
    token-manager.ts                    # createTokenManager(config) → TokenManager
  api/
    client.ts                           # createApiClient(tokenManager, { baseUrl }) → ApiClient
                                        #   exports 4 base URL constants
    types.ts                            # WeComBaseResponse (shared base type only)
  util/
    pagination.ts                       # paginateAll / paginateAllCursor
    batch.ts                            # chunkBatch + BATCH_LIMITS
    validators.ts                       # xorRefinement, validateAuthValue + auth matrices
    privacy.ts                          # stripUserPrivacy, stripUserListPrivacy
    http.ts                             # buildQueryString
    time.ts                             # toUnixSeconds, toUnixMillisString,
                                        #   alignToDayStart/End/HalfDay
  schemas/
    common.ts                           # WeComBaseResponseSchema, LangTextSchema,
                                        #   PaginationInputSchema, XorDocidFormidSchema,
                                        #   UserOrTmpExternalUseridSchema
    auth.ts                             # AuthInfoSchema, Doc/File ACL entry schemas
    approval.ts                         # ControlTypeSchema, ControlDefinitionSchema,
                                        #   ApplyControlValueSchema, etc.
    drive.ts                            # FileTypeSchema, FileAuthScopeSchema, etc.
    smartsheet.ts                       # FieldTypeSchema, CellValueSchema, ViewPropertySchema,
                                        #   all content-permission enums
    doc.ts                              # DocTypeSchema, DocNodeTypeSchema, all node-property enums
    form.ts                             # FormReplyTypeSchema, QuestionExtendSettingSchema, etc.
  modules/
    contact/
      api/
        types.ts                        # Department, User
        department.ts                   # createDepartmentApi(client) → DepartmentApi
        user.ts                         # createUserApi(client) → UserApi
      tools/
        contact-tools.ts                # 3 tool registrations
      register.ts                       # registerContact(server, tokenManager)
    approval/
      api/
        types.ts                        # ApplyEventRequest, ApprovalDetail, ControlValue, TemplateDetail
        approval.ts                     # createApprovalApi(client) → ApprovalApi
        template.ts                     # createTemplateApi(client) → TemplateApi
      tools/
        approval-tools.ts               # 3 instance tools
        template-tools.ts               # 3 template tools
      register.ts                       # registerApproval(server, tokenManager, corpId, options?)
    drive/
      api/
        types.ts                        # Space*, File*, AuthInfo (migrated from src/api/types.ts)
        space.ts                        # createSpaceApi(client) → SpaceApi
        file.ts                         # createFileApi(client) → FileApi
        permission.ts                   # createPermissionApi(client) → PermissionApi
      tools/
        space-tools.ts                  # 4 space tools
        file-tools.ts                   # 8 file tools
        permission-tools.ts             # 9 permission tools
      resources.ts                      # 3 resource templates (wecom-drive:// URI scheme)
      prompts.ts                        # 3 prompt templates
      register.ts                       # registerDrive(server, tokenManager)
    doc/
      api/
        types.ts                        # DocBaseInfo, SmartSheet*, FormInfo, DocPermission
        document.ts                     # createDocApi(client) → DocApi
        content.ts                      # createContentApi(client) → ContentApi
        smartsheet.ts                   # createSmartSheetApi(client) → SmartSheetApi
        form.ts                         # createFormApi(client) → FormApi
        permission.ts                   # createDocPermissionApi(client) → DocPermissionApi
        image.ts                        # createImageApi(client) → ImageApi
      tools/
        doc-management-tools.ts         # 5 document lifecycle tools
        doc-content-tools.ts            # 5 content tools (get_content + edit_content + get_sheet_properties + get_sheet_range_data + edit_sheet)
        smartsheet-tools.ts             # 25 smartsheet CRUD tools (sheet/view/field/record/field_group/content_priv)
        form-tools.ts                   # 5 form tools
        permission-tools.ts             # 4 permission tools
        image-tools.ts                  # 1 image upload tool
      register.ts                       # registerDoc(server, tokenManager)
tests/
  unit/
    config.test.ts                      # loadConfig unit tests (migrated)
    errors.test.ts                      # Error formatting unit tests (migrated)
    modules/
      approval/
        control-value-schema.test.ts    # ControlValue zod discriminated union tests
      doc/
        smartsheet-types.test.ts        # SmartSheet field type schema tests
  integration/
    setup.ts                            # Shared tokenManager, apiClient factories, callTool helper
    modules/
      contact/
        contact.test.ts                 # Department listing, user lookup
      approval/
        approval.test.ts                # Self-loop: apply → approve → get_detail
        template.test.ts                # get_template, update_template (live)
      drive/
        space.test.ts                   # Space lifecycle (migrated)
        file.test.ts                    # File CRUD + upload/download (migrated)
        permission.test.ts              # Permission operations (migrated)
      doc/
        document.test.ts                # Doc create → edit → get_info → delete
        smartsheet.test.ts              # SmartSheet CRUD lifecycle
        form.test.ts                    # Form create → get answers
```

### §2.3 Bootstrap and Wiring

`src/index.ts` target flow:

```typescript
#!/usr/bin/env bun
const config = loadConfig();
const tokenManager = createTokenManager(config);

const server = new McpServer({ name: "wecom-mcp", version: "1.0.0" });

registerContact(server, tokenManager);
registerApproval(server, tokenManager, config.corpId);
registerDrive(server, tokenManager, config.adminUserid);
registerDoc(server, tokenManager);

const transport = new StdioServerTransport();
await server.connect(transport);
```

Notes:
- `tokenManager` is the single shared instance across all modules.
- Each module's `register()` function internally creates its own `ApiClient` with the correct `baseUrl`.
- `registerDrive` takes an extra `adminUserid` parameter for auto-injection on space creation.

### §2.4 Authentication

**TokenManager** interface:

```typescript
interface TokenManager {
  getToken(): Promise<string>;
  invalidate(): void;
}
```

Behavior:
- Fetches token from `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=...&corpsecret=...`
- Caches with 5-minute safety margin before expiry (`SAFETY_MARGIN_MS = 300_000`)
- Deduplicates concurrent refreshes via `pendingRefresh` promise
- `invalidate()` clears cache; next `getToken()` forces a fresh fetch
- No timer-based refresh (MCP is tool-invocation-driven; avoids keeping the event loop alive)
- Single WeCom self-built app secret covers all four module permissions

### §2.5 API Client

```typescript
interface ApiClientOptions {
  baseUrl: string;                    // Required, no default
}

interface ApiClient {
  post<T>(endpoint: string, body: unknown): Promise<T>;
  get<T>(endpoint: string, params?: Record<string, string | number>): Promise<T>;
}

function createApiClient(
  tokenManager: TokenManager,
  options: ApiClientOptions,
  fetchFn?: HttpFetchFn,
): ApiClient;
```

Behavior:
- POST: URL = `${baseUrl}/${endpoint}?access_token=${token}`, body = JSON, `Content-Type: application/json`
- GET: URL = `${baseUrl}/${endpoint}?access_token=${token}&<params as query string>`, no body
- Parses response, checks `errcode !== 0` → throws `WeComApiError`
- On token expired (40014/42001): calls `tokenManager.invalidate()`, then retries the request EXACTLY once (one-shot, not recursive). If the retry also returns 40014/42001, `WeComApiError` propagates to the caller without further retry.
- `fetchFn` parameter enables DI for testing
- Query string for GET built via `buildQueryString` utility (§2.8.5)

**Module base URLs:**

| Module | Constant | Value |
|--------|----------|-------|
| Contact | `CONTACT_BASE_URL` | `https://qyapi.weixin.qq.com/cgi-bin` |
| Approval | `APPROVAL_BASE_URL` | `https://qyapi.weixin.qq.com/cgi-bin/oa` |
| Drive | `DRIVE_BASE_URL` | `https://qyapi.weixin.qq.com/cgi-bin/wedrive` |
| Doc | `DOC_BASE_URL` | `https://qyapi.weixin.qq.com/cgi-bin/wedoc` |

Contact has four GET endpoints (`department/list`, `department/get`, `user/get`, `user/simplelist`) — these use `ApiClient.get()`. Everything else uses `post()`.

### §2.6 Error Handling

Three layers:

**Layer 1 — `WeComApiError`** (the only class in the codebase):
```typescript
class WeComApiError extends Error {
  readonly errcode: number;
  readonly errmsg: string;
  get isTokenExpired(): boolean;  // checks errcode in {40014, 42001}
}
```

**Layer 2 — MCP formatters**:
- `formatMcpResult(data)` → `{ content: [{ type: "text", text: JSON.stringify(data) }] }`
- `formatMcpError(err)` → `{ isError: true, content: [{ type: "text", text: message }] }`

**Layer 3 — `wrapToolHandler<T>(fn, formatResult?)`**:
- Wraps async tool handler with try/catch
- Success: applies optional `formatResult` or defaults to `JSON.stringify`
- Error: calls `formatMcpError`
- All tool handlers MUST use this wrapper

### §2.7 MCP Primitives

**Tools**: Registered via `server.registerTool(name, config, handler)`:
- `name`: string following `<module>_<action>` pattern
- `config.description`: one-line description
- `config.inputSchema`: zod object (each field with `.describe()`)
- `config.annotations`: optional `{ readOnlyHint?: boolean, destructiveHint?: boolean }`
- `handler`: wrapped with `wrapToolHandler`

**Resources** (Drive module only): Registered via `server.registerResource()` with `ResourceTemplate`. URI scheme: `wecom-drive://`.

**Prompts** (Drive module only): Registered via `server.registerPrompt()` with argument definitions.

### §2.8 Shared Utilities

Cross-module helpers that save repeated code across the 79 tools. All utilities live under `src/util/` with one file per concern.

#### §2.8.1 Pagination (`src/util/pagination.ts`)

Abstracts three pagination patterns used across WeCom APIs.

```typescript
// Offset/limit + has_more/next (used by: get_views, get_records, get_field_groups,
//   get_form_statistic, approval_list_instances via new_cursor variant)
interface OffsetPage<T> {
  items: T[];
  total?: number;                     // Not all endpoints return total
  has_more: boolean;
  next?: number;                      // Offset for next call; absent when exhausted
}

// Cursor-based (used by: approval_list_instances with new_cursor/new_next_cursor)
interface CursorPage<T> {
  items: T[];
  next_cursor?: string;               // Absent when exhausted
}

// Fetch-all helper: drains all pages. Caller supplies a single-page fetch fn.
async function paginateAll<T, P>(
  fetchPage: (pageParams: P) => Promise<OffsetPage<T>>,
  initial: P,
  buildNext: (prev: P, offset: number) => P,
): Promise<T[]>;

async function paginateAllCursor<T, P>(
  fetchPage: (pageParams: P) => Promise<CursorPage<T>>,
  initial: P,
  buildNext: (prev: P, cursor: string) => P,
): Promise<T[]>;
```

**Usage principle**: the MCP tool handler passes raw paginated responses to the LLM (LLM paginates) by default. `paginateAll` is only used when the caller explicitly requests a full enumeration — avoid silent full scans on large sheets.

**Malformed-response contract**: `paginateAll` (offset) throws `Error("pagination: has_more=true but next missing")` when `fetchPage` returns `has_more: true` without `next`. Silent truncation could lose data. `paginateAllCursor` has no conflicting signal — absent `next_cursor` is the exhaustion criterion; no malformed case exists.

#### §2.8.2 Batch chunking (`src/util/batch.ts`)

Splits oversized inputs to match per-endpoint batch limits.

```typescript
// Split an array into chunks of at most `size` each.
function chunkBatch<T>(items: T[], size: number): T[][];

// Documented per-endpoint batch limits — hard cap applies:
const BATCH_LIMITS = {
  approvalApplyEvent: 1,              // Not batch-capable
  recordAdd: 500,                     // Soft cap, hard cap not documented
  recordUpdate: 500,
  recordDelete: 500,
  fieldAdd: /* total ≤ 150 — not a batch cap */ 150,
  getFormAnswer: 100,
  driveFileDelete: /* no explicit cap */ undefined,
  driveFileMove: /* no explicit cap */ undefined,
  docFieldGroupUpdate: 100,
  docMemberUpdate: 100,
  docEditContent: 30,
  docEditSheet: 5,
} as const;
```

Tool handlers that accept unbounded arrays MUST split via `chunkBatch(items, BATCH_LIMITS.<name>)` and invoke the underlying API function per chunk, then merge responses.

#### §2.8.3 Validation refinements (`src/util/validators.ts`)

Reusable zod refinements for common constraint patterns.

```typescript
// XOR refinement — exactly ONE of the listed keys must be present.
// Applied via zod's .superRefine() or .refine() on an object schema.
function xorRefinement(keys: string[]): (val: object, ctx: z.RefinementCtx) => void;

// Example usage:
//   z.object({ docid: z.string().optional(), formid: z.string().optional() })
//     .superRefine(xorRefinement(["docid", "formid"]))

// Endpoint-specific auth enum validators (auth value restrictions per endpoint).
// See §4.3 for the raw matrix.
const AUTH_ALLOWED_SPACE_CREATE = [1, 4, 7] as const;
const AUTH_ALLOWED_SPACE_ACL_ADD = [1, 7] as const;
const AUTH_ALLOWED_FILE_ACL_ADD = [1] as const;
const AUTH_ALLOWED_FILE_SETTING = [1, 4] as const;
const AUTH_ALLOWED_DOC_MEMBER = [1, 2, 7] as const;
const AUTH_ALLOWED_DOC_DEPT = [1, 2] as const;

function validateAuthValue(
  auth: number,
  allowed: readonly number[],
  endpoint: string,
): void;

// Conditional refinement — one field's allowed values depend on another field's value.
// Example: when modify_form.oper=2, fill_out_auth must be 0|1 (cannot be 4).
interface ConditionalEnumRule<T extends object> {
  when: (val: T) => boolean;          // Trigger predicate
  field: keyof T;                     // Field subject to constraint
  allowed: readonly unknown[];        // Allowed values of `field` when `when` is true
  message: string;                    // Error message
}

function conditionalEnumRefinement<T extends object>(
  rules: ConditionalEnumRule<T>[],
): (val: T, ctx: z.RefinementCtx) => void;

// Inclusive-only refinement — when certain fields are present, others must be absent.
// Example: doc_get_info only accepts docid (NOT formid) — tool-level guard since both
// docid/formid appear elsewhere (doc_rename, doc_delete, doc_share).
function exclusiveFieldsRefinement(
  forbiddenFields: string[],
  when?: (val: object) => boolean,
): (val: object, ctx: z.RefinementCtx) => void;

// Deprecated-field warning — logs a console.warn when fields marked deprecated
// are present in a request. Does NOT reject; documents the future drop.
// Used by file_acl_add / file_acl_del for the DEPRECATED `type`/`departmentid` fields.
function deprecatedFieldsWarning(
  deprecatedFields: string[],
  replacementHint: string,
): (val: object) => void;
```

**Null vs undefined semantics:** `xorRefinement` and `exclusiveFieldsRefinement` treat `null` the SAME as a non-null value — both count as "field provided" and trigger the refinement. Use `undefined` (or omit the field entirely) to mean "field absent". Rationale: a client sending `{ docid: "d", formid: null }` is expressing intent to set formid; silently ignoring null would let clients bypass XOR constraints.

**Usage in tool schemas:** zod tool input schemas apply `xorRefinement`, `validateAuthValue`, `conditionalEnumRefinement`, `exclusiveFieldsRefinement` at parse time so mismatched inputs fail before hitting WeCom.

**Pre-configured conditional rules** (referenced by specific tools):

| Tool | Rule |
|------|------|
| `doc_modify_form` | When `oper=2`, `form_info.form_setting.fill_out_auth` ∈ {0, 1} (NOT 4) |
| `doc_get_info` | `formid` MUST be absent (only `docid` accepted); if `formid` set, reject pre-flight |
| `drive_add_file_acl` / `drive_delete_file_acl` | Log deprecation warning when `type` or `departmentid` are used; hint: "file-level permissions will transition to userid-only in a future API revision" |
| `drive_update_space_setting` | Log warning when `enable_watermark` is set AND the enterprise is Standard edition (errcode 640016 will be returned) — cannot detect edition client-side, so this is server-error-based fallback via `WECOM_ERROR_CATALOG` |
| `approval_apply_event` | When any `ApplyAttendanceValue.date_range.type = "halfday"`, assert `new_begin` and `new_end` are 00:00:00 or 12:00:00 timestamps (use `alignToDayStart/alignToHalfDay` from §2.8.6 to generate valid values) |

#### §2.8.4 Privacy stripping (`src/util/privacy.ts`)

Enforces the Contact module's scope policy (§4.1): strip PII / HR fields from User responses regardless of what WeCom returns.

```typescript
// Fields to strip from any user-object response.
const USER_PRIVACY_FIELDS = [
  "mobile", "email", "biz_mail",
  "avatar", "thumb_avatar", "gender", "qr_code", "address",
  "position", "telephone", "alias",
  "extattr", "external_position", "external_profile",
] as const;

function stripUserPrivacy<T extends object>(user: T): Omit<T, typeof USER_PRIVACY_FIELDS[number]>;

// Applied per-entry in list responses
function stripUserListPrivacy<T extends object>(users: T[]): Array<Omit<T, typeof USER_PRIVACY_FIELDS[number]>>;
```

The Contact module's API functions (`getUser`, `listUsers`) MUST pipe responses through these helpers before returning to the MCP layer. Unit tests assert that the stripped fields are NEVER present in the outbound response, even if WeCom returns them.

#### §2.8.5 HTTP query string (`src/util/http.ts`)

Builds query strings for `ApiClient.get()` requests.

```typescript
// URL-encodes keys and values; skips null/undefined; stringifies numbers.
function buildQueryString(params: Record<string, string | number | undefined | null>): string;

// Returns the "key=value&key=value" portion (no leading "?" or "&").
// ApiClient prepends the access_token parameter.
```

#### §2.8.6 Timestamp utilities (`src/util/time.ts`)

Normalizes WeCom's inconsistent time representations.

```typescript
// Seconds (WeCom default for most timestamps)
function toUnixSeconds(date: Date | number): number;

// Milliseconds as string (used by smartsheet FIELD_TYPE_DATE_TIME, FilterDateTimeValue)
function toUnixMillisString(date: Date | number): string;

// Align to start-of-day / end-of-day in a timezone (default Asia/Shanghai).
// Required by: Attendance halfday (must be 00:00 or 12:00),
//              get_form_statistic start_time (00:00:00), end_time (23:59:59)
function alignToDayStart(date: Date | number, tz?: string): number;   // Unix seconds
function alignToDayEnd(date: Date | number, tz?: string): number;     // Unix seconds
function alignToHalfDay(date: Date | number, half: "AM" | "PM", tz?: string): number;
```

#### §2.8.7 WeCom error catalog (extension to `src/errors.ts`)

Maps known WeCom error codes to human-readable messages and LLM-actionable suggestions.

```typescript
interface WeComErrorInfo {
  message: string;                    // Human-readable English summary
  suggestion?: string;                // Action hint for the LLM (what to do about it)
}

const WECOM_ERROR_CATALOG: Record<number, WeComErrorInfo> = {
  // ── Token lifecycle (auto-handled by ApiClient retry) ──────────────────
  40014: { message: "Invalid access_token",
           suggestion: "Token manager will auto-refresh; if persistent, verify corp secret" },
  42001: { message: "Access_token expired",
           suggestion: "Token manager will auto-refresh" },

  // ── Deprecated parameters (Drive) ──────────────────────────────────────
  40203: { message: "Deprecated parameter in request (likely top-level userid)",
           suggestion: "Remove userid from request — identity is inferred from access_token" },

  // ── Contact (6xxxx range) ──────────────────────────────────────────────
  60011: { message: "Caller has no permission to access the requested object (user/department)",
           suggestion: "Verify the department/user is within the app's visible scope in admin console" },
  60111: { message: "userid not found, or outside the caller's visible scope",
           suggestion: "Check the userid spelling; verify the user is in the app's visible scope" },

  // ── Approval (301xxx range) ────────────────────────────────────────────
  301025: { message: "Invalid request parameter",
            suggestion: "Check required fields, enum values, and shape against the template" },
  301026: { message: "Internal error fetching approval data",
            suggestion: "Transient — retry. If persistent, escalate to WeCom support" },
  301055: { message: "No approval app permission, or submitter/target outside visible scope",
            suggestion: "Verify app is in '审批-可调用接口的应用'; verify submitter is in visible scope" },
  301056: { message: "Approval app is disabled",
            suggestion: "Re-enable the approval app in the admin console" },
  301057: { message: "Internal error during approval submission",
            suggestion: "Transient — retry. If persistent, reduce apply_data payload or escalate" },
  301079: { message: "Attendance time conflicts with existing approval",
            suggestion: "Query existing Vacation/Attendance instances for the same user and adjust the time range" },
  301086: { message: "Approval control parameter error",
            suggestion: "Review the failing control's `config` shape against §4.2 per-control spec" },
  301087: { message: "Enterprise template count exceeds limit",
            suggestion: "Delete unused templates from the admin console before creating new ones" },
  301088: { message: "App lacks approval permission",
            suggestion: "Grant approval permission to the app in the admin console" },
  301112: { message: "Time range too wide for batch query",
            suggestion: "Narrow the range (≤31 days) and retry" },
  301115: { message: "Template has a custom print format; cannot be modified via API",
            suggestion: "Edit the template in the admin console, or remove the custom print format first" },

  // ── Drive (640xxx range) ───────────────────────────────────────────────
  640016: { message: "Watermark setting not supported for this account tier",
            suggestion: "enable_watermark is a Professional-edition feature; skip this setting for Standard accounts" },

  // ── Generic ────────────────────────────────────────────────────────────
  [-1]: { message: "Unknown WeCom internal error",
          suggestion: "Transient — retry once. If persistent, report the full errmsg to WeCom support" },
  620004: { message: "Server internal error",
            suggestion: "Transient — retry. If persistent, escalate" },
};
// Note: WeCom's error code space is large and codes are added over time.
// Unknown codes should fall through to a generic formatter using `errmsg` verbatim.
// The catalog provides value-add (human-readable message + suggestion) for KNOWN codes only.

// Enhanced formatMcpError uses the catalog
function formatMcpError(err: unknown): McpToolResult;
// Output shape when catalog match exists:
//   { isError: true, content: [{ type: "text", text: "<errmsg> (errcode=<N>): <message>. Suggestion: <hint>" }] }
```

### §2.9 Resource Cache (`src/util/resource-cache.ts`)

Generic factory for the "Near-zero state" exception documented in §1 Design Philosophy. Each cache holds a `{id, name, ...}` index of top-level WeCom resources that lack a list-API. Four modules instantiate the factory with their own id type and filename:

| Module | Filename (under `~/.wecom-mcp/<corp_id>/`) | ID type |
|---|---|---|
| Approval | `approval-templates.json` | `template_id` |
| Drive | `drive-spaces.json` | `spaceid` |
| Doc (docs) | `doc-documents.json` | `docid` |
| Doc (forms) | `doc-forms.json` | `formid` |

**Factory shape:**

```typescript
interface ResourceCache<Entry extends { id: string }> {
  list(): Promise<Entry[]>;
  get(id: string): Promise<Entry | undefined>;
  upsert(entry: Entry): Promise<void>;
  /** Remove entry; returns true iff it existed. Idempotent. */
  evict(id: string): Promise<boolean>;
}

interface ResourceCacheOptions {
  corpId: string;
  cacheDir: string;
  filename: string;              // e.g. "drive-spaces.json"
}

function createResourceCache<E extends { id: string }>(
  opts: ResourceCacheOptions,
): ResourceCache<E>;
```

**Invariants (shared across all four caches — enforced once in this util, verified in T-D.9):**
- `corpId` validated against `/^[A-Za-z0-9_-]+$/` (path-traversal guard).
- Reads tolerate ENOENT / malformed JSON (return empty cache).
- Writes are atomic: JSON.stringify → `.tmp-<pid>-<ts>-<rand>` → `rename(2)`.
- Per-instance `writeChain` serializes `upsert` / `evict` so concurrent tool invocations don't lose updates.
- No in-memory cache — every call reads/writes the file. Assumed scale: few hundred entries per type per corp.

**Module wrappers.** Each module keeps a thin typed facade (e.g. `TemplateCache`, `SpaceCache`) that adds write-through semantics appropriate to its lifecycle:
- `recordCreate` — sets `created_at`
- `recordUpdate` — preserves `created_at`, refreshes `name`
- `recordFetch` — opportunistic upsert on successful get_*; stores optional `definition` / fetched snapshot
- `evict` — exposed by the generic cache directly

**Write-through is best-effort.** Tool handlers wrap cache writes in a `safeCacheWrite` helper that catches and logs to stderr (not stdout, per MCP stdio contract) — cache I/O errors MUST NOT bubble up after a successful WeCom API call, or the LLM will retry and create duplicates (T-D.9 reviewer finding I2).

### §2.10 Shared Schemas (`src/schemas/`)

Reusable zod schemas for types that appear across multiple tools. One file per subject:

```
src/schemas/
  common.ts       — Shared primitives (WeComBaseResponse, LangText, pagination, XOR docid/formid, user/tmp-external-userid)
  auth.ts         — Permission entries (AuthInfo + per-endpoint ACL variants; Doc auth enums)
  approval.ts     — Control types (17 write + 18 read), ControlDefinition / TemplateControlDefinition /
                    ApplyControlValue / ControlInstance unions, SpStatus / ProcessConfig / FormSetting
  drive.ts        — FileType / FileCreateType / FileStatus / FileSortType / FileAuthScope / ShareUrlAuth /
                    SpaceSecureSetting
  smartsheet.ts   — FieldType (24) + per-field property shapes, ViewType + ViewProperty with nested
                    Filter/Sort/Group/ColorConfig, CellValue union (12 variants), content-permission enums
  doc.ts          — DocType / DocNodeType + per-type property shapes and passthrough enums (see §4.4)
  form.ts         — FormReplyType (14), QuestionExtendSetting (discriminated by reply_type),
                    FillOutAuth / RepeatType / ForkFinishType / FormStatReqType
```

Per-file contents are authoritative in §4 (per-tool types); this index is only a navigation aid. Contact has no dedicated file — its types are minimal and co-located with the Contact module.

**Organization rules:**
- One file per subject (Contact has no dedicated file since its types are minimal; its schemas live in the Contact module's `api/schemas.ts`)
- Shared types used by 2+ modules live in `src/schemas/common.ts` (e.g., `LangTextSchema`)
- Module-specific shared types live in the module's own subject file under `src/schemas/`
- Schema names end in `Schema` (e.g., `FieldTypeSchema`) to distinguish from the TypeScript type (`FieldType`)
- Each schema is exported as both a zod schema AND its inferred TypeScript type via `z.infer<typeof FooSchema>`

**Dual export pattern:**
```typescript
// src/schemas/approval.ts
export const ControlTypeSchema = z.enum(["Text", "Textarea", /* ... 15 more */]);
export type ControlType = z.infer<typeof ControlTypeSchema>;
```

This keeps the TypeScript type and runtime schema in sync — modifying the schema auto-updates the type.

**Anti-pattern**: do NOT duplicate zod schemas inside tool registration sites. If a schema is used by 2+ tools, promote it to `src/schemas/`. Single-use schemas (e.g., a simple `{ fileid: string }` request shape) can stay inline in the tool file.

---

## §3 Conventions

### §3.1 TypeScript

- `strict: true`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`
- No `any` type escapes
- `readonly` on interface properties where mutation is not needed
- Request/response type field names match WeCom API exactly (snake_case)
- All response types extend `WeComBaseResponse { errcode: number; errmsg: string }`

### §3.2 Naming

| Entity | Convention | Example |
|--------|-----------|---------|
| Tool name | **verb-first** — see patterns below | `drive_create_space`, `doc_smartsheet_add_records` |
| API function | camelCase | `createDoc`, `getApprovalDetail` |
| Type/Interface | PascalCase | `SpaceCreateRequest`, `ApprovalDetail` |
| File | kebab-case | `space-tools.ts`, `token-manager.ts` |
| Constant | UPPER_SNAKE_CASE | `DRIVE_BASE_URL`, `SAFETY_MARGIN_MS` |
| Factory function | `create<Name>` | `createApiClient`, `createSpaceApi` |
| Register function | `register<Module>` | `registerContact`, `registerDrive` |

**Tool naming — single verb-first rule**: `<module>_[<sub-module>_]<verb>_[<target>]`. All tools follow this shape, choosing the form that matches the module's sub-entity structure:

| Form | When to use | Example |
|------|-------------|---------|
| `<module>_<verb>` | The module itself is the operand; no target noun needed | `doc_create`, `doc_rename`, `doc_delete`, `doc_share` |
| `<module>_<verb>_<target>` | Single-layer module, verb acts on a target noun | `contact_get_user`, `approval_create_template`, `doc_get_form_info`, `doc_set_member`, `doc_upload_image`, `drive_create_space`, `drive_upload_file`, `drive_get_file_permission` |
| `<module>_<sub-module>_<verb>_<target>` | Module has a distinct sub-module with its own entity graph | `doc_smartsheet_add_records`, `doc_smartsheet_get_views`, `doc_smartsheet_get_content_priv`, `doc_smartsheet_update_content_priv_rule_members` |

**Standard verb prefixes**:
- Info queries use `get_` even when the WeCom endpoint omits it (`drive_get_space_info`, NOT `drive_space_info`).
- List queries use plural target nouns (`drive_list_files`, NOT `drive_list_file`).
- `*_setting` operations use `update_` prefix (`drive_update_space_setting`, NOT `drive_space_setting`).
- Canonical verbs: `create`, `get`, `list`, `update`, `delete`, `add`, `set`, `share`, `dismiss`, `move`, `upload`, `download`, `rename`, `modify`, `apply`, `edit`.

**Stability**: tool names are part of the public MCP contract. Renames are breaking changes for integrated MCP clients. New tools MUST follow the verb-first shape from the start; DO NOT add entity-first (`drive_space_create`) names even if the underlying WeCom endpoint phrases it that way.

### §3.3 Tool Implementation Pattern

Canonical tool registration:

```typescript
server.registerTool("module_verb_target", {
  description: "One-line description of what this tool does",
  inputSchema: {
    param: z.string().describe("Parameter description"),
    optional_param: z.number().optional().describe("Optional parameter"),
  },
  annotations: { readOnlyHint: true },  // if applicable
}, wrapToolHandler(
  (args) => api.someMethod(args),
  (result, args) => `Human-readable success message`,  // optional formatter
));
```

Annotation rules:
- `readOnlyHint: true` on all query/get/list/info/download/share tools
- `destructiveHint: true` on all delete/dismiss/acl_del tools
- No annotations on create/update/rename/move/setting/upload tools

### §3.4 API Function Pattern

Canonical API factory:

```typescript
export interface SomeApi {
  methodName(params: RequestType): Promise<ResponseType>;
}

export function createSomeApi(client: ApiClient): SomeApi {
  return {
    methodName: (params) => client.post("endpoint_name", params),
  };
}
```

Rules:
- API functions are pure: they take params and return promises
- No MCP awareness (no `wrapToolHandler`, no MCP types)
- One factory per domain (space, file, permission, etc.)
- Client is injected, never imported

### §3.5 Testing

- **Unit tests** (`tests/unit/`): Schema validation, fetch-mocked API tests, pure logic. Default `bun test` runs only unit tests.
- **Integration tests** (`tests/integration/`): Real WeCom API calls. Self-contained lifecycle (create in `beforeAll`, cleanup in `afterAll`).
- Test file naming mirrors source structure
- `bun:test` framework with `describe`/`test`/`expect`

### §3.6 Git Commit Format

`type(scope): description`

Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`
Scopes: module names (`contact`, `approval`, `drive`, `doc`), `api`, `auth`, `tools`

### §3.7 Forward Compatibility Strategy

Several WeCom enums are explicitly extensible per the docs — values may be added in future API revisions. The spec's handling rules:

**Extensible enums identified:**
- `CellValue` variants (§4.4 SmartSheet) — docs state "暂时只支持" for text/link
- `FormReplyType` (§4.4 Forms) — 14 values today with unused gaps (4/6-8/12-13/20-21) suggesting future types
- `FieldType` (§4.4 SmartSheet) — has grown from 18 → 24 → 25 values across doc revisions we've seen
- `ControlType` (§4.2 Approval) — 17 write values + `Formula` and `PunchCorrection` added as read-only variants later
- Error codes (`WECOM_ERROR_CATALOG`) — WeCom adds new codes over time

**Client-side policy:**

| Direction | Strategy | Rationale |
|-----------|----------|-----------|
| **Request (write)** | **Strict** — reject unknown enum values at zod-parse time (use `z.enum(...)`, not `z.string()`) | Sending an unknown value hits WeCom, gets a validation error, wastes a round trip |
| **Response (read)** | **Lenient** — accept unknown enum values without parse failure; preserve them as raw strings/numbers | A new WeCom API revision must not break existing deployments |
| **Schema definition** | Prefer `z.enum([...known])` for writes; use `z.union([z.enum([...known]), z.string()])` or `z.unknown()` for reads | Writes benefit from strict types; reads need graceful degradation |
| **Discriminated unions** | For `CellValue` / `ControlValue` / etc.: wrap as `z.union([...known_shapes, passthroughSchema])` where `passthroughSchema` captures unrecognized variants for read-side tolerance | Unknown discriminator value falls through to passthrough, still returned to LLM as structured data |
| **Error codes** | Fall through to default formatter using `errmsg` verbatim when code not in `WECOM_ERROR_CATALOG` | Unknown errors still surface meaningfully, just without the enhanced suggestion |

**Logging on unknown variants**: when a read-side parser encounters an unknown enum value, it SHOULD log the value + endpoint at debug level (via `console.debug`, not a user-visible warning) so that spec drift can be detected and the spec updated. The tool still succeeds — degradation is silent from the user's perspective.

**Passthrough shape** — when a discriminated union cannot match a variant:

```typescript
interface PassthroughValue {
  _unknown: true;                     // Marker for passthrough payload
  raw: unknown;                       // Original JSON value
}
```

`CellValue` and `ControlInstance` union types SHOULD include this variant when decoded from responses; tool handlers surface the raw payload to the LLM, which can reason about it even without a typed shape.

---

## §4 Module Specifications

### §4.0 Implementation Checklist Template

Each tool section ends with an **Implementation Checklist** block that wires the tool to the utilities in §2.8–2.9 and captures tool-specific implementation requirements. Checklists are INCREMENTAL — they list only what deviates from the default pattern documented here.

**Default pattern (applies to every tool unless noted):**

1. **HTTP**: POST via `ApiClient.post(endpoint, body)`
2. **Input validation**: zod schema at tool registration (`server.registerTool(...)` inputSchema). Each field typed per the tool's Request interface.
3. **Handler wrapping**: every handler MUST go through `wrapToolHandler` (§2.6). No direct error handling in the tool body.
4. **Base URL**: from module-level constant (`CONTACT_BASE_URL` / `APPROVAL_BASE_URL` / `DRIVE_BASE_URL` / `DOC_BASE_URL`) passed to `createApiClient`.
5. **Response**: raw WeCom response passed through as JSON via `formatMcpResult` / `JSON.stringify`. No post-processing.
6. **Error handling**: relies on `ApiClient`'s auto-retry on 40014/42001, then `WeComApiError` propagation. `formatMcpError` looks up known codes in `WECOM_ERROR_CATALOG`.
7. **Batch / preflight / privacy stripping / time alignment**: none by default.

**Checklist deltas** listed per tool cover:
- Non-default HTTP method (GET for Contact reads)
- Input validation refinements (xor / conditional / auth-subset / deprecated-field warnings)
- Batch handling (which `BATCH_LIMITS` key; whether chunking is required)
- Preflight chain (dependency tools to call first)
- Response post-processing (privacy stripping, type narrowing)
- Time-value alignment (halfday / day-boundary normalization)
- Tool-specific errors to document explicitly for the LLM
- Annotations (`readOnlyHint` / `destructiveHint`)

A tool with **no checklist deviations** simply notes "Standard pattern" — shorthand for "follows all 7 defaults, no extras."

---

### §4.1 Contact Module

**Base URL**: `https://qyapi.weixin.qq.com/cgi-bin`
**Status**: Done (T-C.5 integration pending live creds)
**Scope policy**: This module exposes only basic organizational fields (userid, name, department, leadership, status). Privacy-sensitive and HR fields (mobile, email, avatar, gender, position, telephone, address, qr_code, extattr, external_profile, etc.) are intentionally NOT exposed, even when the underlying WeCom API returns them. The MCP tool handler strips these fields from responses.

#### Tools (3, all `readOnlyHint: true`)

| Tool Name | HTTP | Endpoint | Description |
|-----------|------|----------|-------------|
| `contact_list_departments` | GET | `department/list?id={id}` | List department and all descendants with full info (id, name, parentid, leader, order) |
| `contact_list_users` | GET | `user/list?department_id={id}` | List direct members of a department with org details (does NOT recurse into sub-departments) |
| `contact_get_user` | GET | `user/get?userid={userid}` | Get single user detail by userid |

#### Input Schemas

| Tool | Parameters |
|------|-----------|
| `contact_list_departments` | `id?: number` (root dept to traverse from; omit for full org tree) |
| `contact_list_users` | `department_id: number` (sub-departments NOT included; call `contact_list_departments` and recurse manually if needed) |
| `contact_get_user` | `userid: string` |

#### Key Types

```typescript
interface Department {
  id: number;
  name: string;
  name_en: string;
  department_leader: string[];       // userids of department leaders
  parentid: number;                  // root department is 1
  order: number;                     // sort order within parent
}

interface User {
  userid: string;
  name: string;
  department: number[];               // dept IDs the app can see
  order: number[];                    // sort order per department, aligns with department[]
  is_leader_in_dept: number[];        // 0|1 per department, aligns with department[]
  direct_leader: string[];            // direct leader userids (max 1)
  main_department?: number;           // primary department (if app has view permission)
  status: 1 | 2 | 4 | 5;              // 1=activated, 2=disabled, 4=not_activated, 5=left
}
```

**Scope**: Only basic organizational fields are exposed. Privacy-sensitive fields returned by the WeCom API (`mobile`, `email`, `biz_mail`, `avatar`, `thumb_avatar`, `gender`, `qr_code`, `address`, `position`, `telephone`, `alias`, `extattr`, `external_position`, `external_profile`) are intentionally stripped from the response. The MCP server does not surface PII or HR-restricted attributes.

**userid constraints**: 1–64 bytes, case-insensitive, unique within the enterprise.

#### API Functions

```typescript
interface DepartmentApi {
  listDepartments(params: { id?: number }): Promise<{ department: Department[] }>;
}

interface UserApi {
  listUsers(params: { department_id: number }): Promise<{ userlist: User[] }>;
  getUser(params: { userid: string }): Promise<User>;
}
```

---

#### Tool: `contact_list_departments`

Lists a department and all its descendants (recursive tree) via the `department/list` endpoint. The root parameter is optional — omit for the entire visible organization tree.

**Request/Response:**

```typescript
interface ContactListDepartmentsRequest {
  id?: number;                        // Root department to traverse; omit for full org tree. uint32 range.
}

interface ContactListDepartmentsResponse extends WeComBaseResponse {
  department: Department[];           // Full tree rooted at `id` (or the app's visible root if omitted)
}
```

**Constraints:**
- `id` must be a department the app has view permission for; otherwise errcode 60011 (no permission)
- Response is a flat array; parent-child relationships are encoded via each entry's `parentid` (root = 1)

**Implementation Checklist:**
- HTTP: GET via `ApiClient.get()` — build query string via `buildQueryString` (§2.8.5)
- Input validation: `id?: z.number().int().nonnegative().optional()`
- Preflight: none
- Response post-processing: none (Department carries no PII)
- Expected errors: `40014`/`42001` (token, auto-retry) / `60011` (no permission)
- Handler strategy: raw passthrough of `department[]` as JSON

---

#### Tool: `contact_list_users`

Lists direct members of a single department via `user/list`. **Does NOT recurse** into sub-departments — for recursive enumeration, call `contact_list_departments` first and iterate per dept.

**Request/Response:**

```typescript
interface ContactListUsersRequest {
  department_id: number;              // uint32. REQUIRED.
}

interface ContactListUsersResponse extends WeComBaseResponse {
  userlist: User[];                   // Direct members only; each passed through stripUserPrivacy
}
```

**Constraints:**
- `department_id` must be within the app's visible scope
- Returns empty `userlist` if the department has no direct members (still succeeds)

**Implementation Checklist:**
- HTTP: GET via `ApiClient.get()` + `buildQueryString`
- Input validation: `department_id: z.number().int().positive()`
- Preflight: none; but **to enumerate an entire sub-tree, preflight = `contact_list_departments` then iterate**
- Response post-processing: **MUST apply `stripUserListPrivacy`** (§2.8.4) to `userlist` before returning
- Expected errors: `40014`/`42001` (token) / `60011` (no permission on dept)
- Handler strategy: raw passthrough AFTER privacy stripping
- **Unit test**: assert that none of `USER_PRIVACY_FIELDS` appear in the response after the handler runs, even when fed a mock response that includes those fields

---

#### Tool: `contact_get_user`

Fetches a single user's organizational profile via `user/get`. Privacy-sensitive fields are stripped from the response before it reaches the LLM.

**Request/Response:**

```typescript
interface ContactGetUserRequest {
  userid: string;                     // 1–64 bytes, case-insensitive, unique per enterprise
}

interface ContactGetUserResponse extends WeComBaseResponse {
  // User fields after stripUserPrivacy (see Key Types for the full User interface)
  userid: string;
  name: string;
  department: number[];
  order: number[];
  is_leader_in_dept: number[];
  direct_leader: string[];
  main_department?: number;
  status: 1 | 2 | 4 | 5;
}
```

**Constraints:**
- `userid` length 1..64 bytes (UTF-8 byte length, not character count — Chinese characters are multiple bytes)
- Case-insensitive lookup (backend normalizes) but clients SHOULD pass the canonical form
- Returns errcode 60111 when userid does not exist or is outside visible scope

**Implementation Checklist:**
- HTTP: GET via `ApiClient.get()` + `buildQueryString`
- Input validation: `userid: z.string().min(1).max(64)` — byte length check optional since WeCom validates server-side
- Preflight: none
- Response post-processing: **MUST apply `stripUserPrivacy`** (§2.8.4) before returning
- Expected errors: `40014`/`42001` / `60111` (userid not found or invisible)
- Handler strategy: raw passthrough AFTER privacy stripping
- **Unit test**: feed a mock response with `mobile`/`email`/`avatar`/etc. populated, assert they are absent from the handler's output

---

### §4.2 Approval Module

**Base URL**: `https://qyapi.weixin.qq.com/cgi-bin/oa`
**Status**: Done (T-D.8 integration pending live creds + TEST_APPROVAL_TEMPLATE_ID)

**Module-wide notes:**
- Rate limit: 600 requests/minute per endpoint (enforced by WeCom)
- Self-built app must be configured in "审批 - 可调用接口的应用" in the WeCom admin console
- Since 2023-12-01, newly created apps cannot call approval endpoints using the system app secret (must use self-built or proxy-developed app secret). Existing enterprises are grandfathered.

#### Tools (7)

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `approval_apply_event` | `applyevent` | Submit a new approval request | — |
| `approval_get_detail` | `getapprovaldetail` | Get approval instance detail by sp_no | `readOnlyHint` |
| `approval_list_instances` | `getapprovalinfo` | Batch query instance IDs by time range and filters | `readOnlyHint` |
| `approval_get_template` | `gettemplatedetail` | Get template structure (controls, workflow) | `readOnlyHint` |
| `approval_create_template` | `approval/create_template` | Create a new approval template | — |
| `approval_update_template` | `approval/update_template` | Update an existing approval template | — |
| `approval_evict_template_cache` | (local — no API call) | Remove a template entry from the LOCAL MCP cache | `destructiveHint` |

**Tool UX note**: `approval_apply_event` description must state: "Call `approval_get_template` first to understand the template structure before constructing `apply_data.contents`."

#### Resources (2)

WeCom has no `list_templates` API — once a template is created via `approval_create_template`, the template_id is only visible in the current conversation context. To let LLMs enumerate and re-target templates across sessions, the approval module exposes MCP Resources backed by a local JSON cache.

| Resource URI | List support | Description |
|--------------|--------------|-------------|
| `wecom-approval://templates` | ✓ (listable) | Full list of cached templates — `{template_id, name, created_at, last_fetched_at}[]` |
| `wecom-approval://templates/{template_id}` | ✗ (template URI) | Single template's cached metadata + full definition (if `approval_get_template` has ever been called for it) |

**Cache location**: `~/.wecom-mcp/<corp_id>/approval-templates.json`

- Per-corp isolation — different tenants do NOT share cache.
- Auto-created on first write. Missing file = empty cache (not an error).
- Contents: one JSON object keyed by `template_id`, with `name`, `created_at`, `last_fetched_at`, optional `definition` (the full `approval_get_template` response), optional `name_from_api` (latest server-side name).

**Write-through triggers** (all update cache on successful API response):
- `approval_create_template` — inserts new entry with `template_id`, `name` (from the request's `template_name[0].text`), `created_at = now`.
- `approval_update_template` — refreshes `name` and `last_fetched_at`; merges into existing entry.
- `approval_get_template` — upserts entry; sets `definition` to the response and `last_fetched_at = now`. Entries created via this path (never seen via create/update) have no `created_at` — only `last_fetched_at`.

**Stateless principle — documented exception**: the core project philosophy (`§1 Design Philosophy`) states "MCP server holds no persistent state; token caching is the sole in-memory state." The approval template registry is a documented exception. Rationale: WeCom's absence of a list_templates endpoint is a genuine gap that no stateless design can bridge. Storing just `{template_id, name}` pairs (≤ a few hundred per corp in practice) in a local JSON is the minimum viable persistence, using MCP's own Resources primitive rather than inventing ad-hoc file schemes. No other module adds persistent state.

**Corp ID injection**: the cache path uses the `corp_id` from `loadConfig()`. The cache factory receives it via DI (`createTemplateCache({ corpId, cacheDir })`), not via environment lookup inside the module. Tests pass a temp directory.

#### Shared Types

```typescript
// Multilingual text — used across template name, control titles, placeholders, etc.
// Chinese uses "zh_CN" (underscore, NOT "zh-CN"). English uses "en".
interface LangText {
  text: string;
  lang: "zh_CN" | "en";
}

// All supported control types. "Formula" and "PunchCorrection" are read-only
// (returned by get_template/get_detail but NOT accepted by create/update/apply APIs).
type ControlType =
  | "Text"              // Single-line text
  | "Textarea"          // Multi-line text
  | "Number"            // Number input
  | "Money"             // Currency input
  | "Date"              // Date or datetime picker
  | "Selector"          // Single/multi-select dropdown
  | "Contact"           // User/department picker
  | "Tips"              // Display-only rich text (no user input)
  | "File"              // File/image attachment
  | "Table"             // Nested line items (can contain other controls)
  | "Location"          // Geographic location
  | "RelatedApproval"   // Link to another approval instance
  | "DateRange"         // Duration (hours/half-days)
  | "PhoneNumber"       // Phone number input
  | "Vacation"          // Leave/vacation control (attendance family)
  | "Attendance"        // Business trip/outing/overtime (attendance family)
  | "BankAccount"       // Bank account details
  | "Formula"           // Computed value; READ-ONLY
  | "PunchCorrection";  // Punch correction; READ-ONLY (instance-only)
```

---

#### Tool: `approval_create_template`

Creates a new approval template. Template becomes active immediately with default workflow configuration.

**Request shape**:

```typescript
interface CreateTemplateRequest {
  template_name: LangText[];          // Multilingual template name (≤ 40 chars per text)
  template_content: {
    controls: ControlDefinition[];    // Ordered list of form controls
  };
}

interface CreateTemplateResponse {
  template_id: string;
}
```

**Control structure** — every control has two parts:

```typescript
interface ControlProperty {
  control: ControlType;                // Which of the 17 types (discriminator)
  id: string;                          // Format: "<ControlType>-<NN>", e.g. "Text-01". Unique within template.
  title: LangText[];                   // Display name (≤ 40 chars per text)
  placeholder?: LangText[];            // Hint text (≤ 80 chars per text)
  require?: 0 | 1;                     // 0=optional (default), 1=required
  un_print?: 0 | 1;                    // 0=printable (default), 1=not printable
}

// Discriminated union: `property.control` determines the `config` shape
type ControlDefinition =
  | { property: ControlProperty & { control: "Text" | "Textarea" | "Number" | "Money" | "PhoneNumber" | "BankAccount" | "Vacation" }; config: Record<string, never> }
  | { property: ControlProperty & { control: "Date" }; config: DateConfig }
  | { property: ControlProperty & { control: "Selector" }; config: SelectorConfig }
  | { property: ControlProperty & { control: "Contact" }; config: ContactConfig }
  | { property: ControlProperty & { control: "Tips" }; config: TipsConfig }
  | { property: ControlProperty & { control: "File" }; config: FileConfig }
  | { property: ControlProperty & { control: "Table" }; config: TableConfig }
  | { property: ControlProperty & { control: "Location" }; config: LocationConfig }
  | { property: ControlProperty & { control: "RelatedApproval" }; config: RelatedApprovalConfig }
  | { property: ControlProperty & { control: "DateRange" }; config: DateRangeConfig }
  | { property: ControlProperty & { control: "Attendance" }; config: AttendanceConfig };
```

**Per-control config types:**

```typescript
// Date — day or datetime picker
interface DateConfig {
  date: { type: "day" | "hour" };
}

// Selector — single/multi-select with options
interface SelectorOption {
  key: string;                        // Unique option key
  value: LangText;                    // Display label
}
interface SelectorConfig {
  selector: {
    type: "single" | "multi";
    options: SelectorOption[];
  };
}

// Contact — user or department picker
interface ContactConfig {
  contact: {
    type: "single" | "multi";
    mode: "user" | "department";
  };
}

// Tips — read-only rich text with optional embedded link
interface TipsSubText {
  type: 1 | 2;                        // 1=plain text, 2=link
  content: {
    plain_text?: { content: string };           // when type=1
    link?: { title: string; url: string };      // when type=2
  };
}
interface TipsContentItem {
  text: { sub_text: TipsSubText[] };
  lang: "zh_CN" | "en";
}
interface TipsConfig {
  tips: { tips_content: TipsContentItem[] };
}

// File — attachment control
interface FileConfig {
  file: { is_only_photo: 0 | 1 };     // 1=camera only, 0=any file
}

// Table — nested line items
interface TableConfig {
  table: {
    print_format: 0 | 1;              // 0=merged row, 1=split rows
    children: ControlDefinition[];    // Nested controls (cannot contain Table/Vacation/Attendance)
  };
}

// Location — geo picker
interface LocationConfig {
  location: { distance: 100 | 200 | 300 };   // Accuracy in meters
}

// RelatedApproval — link to another approval
interface RelatedApprovalConfig {
  related_approval: {
    template_id: string[];            // Allowed template IDs; empty = any template
  };
}

// DateRange — duration picker
interface DateRangeConfig {
  date_range: {
    type: "hour" | "halfday";
    official_holiday: 0 | 1;          // 0=natural days, 1=work days
    perday_duration: number;          // Seconds per day, 1..86400
  };
}

// Attendance — business trip / outing / overtime
interface AttendanceConfig {
  attendance: {
    type: 3 | 4 | 5;                  // 3=business trip, 4=outing, 5=overtime
    date_range: {
      type: "halfday" | "hour";
      official_holiday: 0 | 1;
      perday_duration: number;        // Seconds, 1..86400
    };
  };
}
```

**Empty-config controls** (use `config: {}`): `Text`, `Textarea`, `Number`, `Money`, `PhoneNumber`, `BankAccount`, `Vacation`

**Template creation constraints:**
- Template name must be unique within the enterprise
- Each `LangText.text` in `template_name`: ≤ 40 chars
- Control `id` format: `<ControlType>-<NN>` (e.g., `Text-01`); unique within template
- Control `title.text`: ≤ 40 chars; cannot duplicate within template
- Control `placeholder.text`: ≤ 80 chars
- `Attendance` title is fixed by WeCom (customization ignored)
- `Vacation` and `Attendance` do NOT support `require: 0` or `un_print: 1`
- Only ONE attendance-family control per template (either `Vacation` OR `Attendance`, not both)
- `Table.children` cannot contain `Table`, `Vacation`, or `Attendance`
- `Tips` plain-text + link title total ≤ 800 chars; URL ≤ 600 chars
- `Tips` supports only ONE link per `sub_text` chain

**Expected errcodes**: 301086, 301087, 301088 — descriptions in §2.8.7.

**Implementation Checklist:**
- Input validation: zod `ControlDefinitionSchema` (discriminated union on `property.control`, 11 variants, §2.9 approval.ts); `LangTextSchema` for multi-lang fields
- Preflight: none
- Batch: none (single template per call)
- Errors to surface: 301086 / 301087 / 301088 (catalogued)
- Rate limit note: 600/min shared across all approval endpoints
- Annotation: none (write)

---

#### Tool: `approval_update_template`

Updates an existing template's name and/or controls. Existing workflow and rule configurations are preserved. Only templates created by the calling app can be updated.

**Request shape**:

```typescript
interface UpdateTemplateRequest {
  template_id: string;                // Template to update (required)
  template_name: LangText[];          // Same constraints as create (≤ 40 chars per text, unique)
  template_content: {
    controls: ControlDefinition[];    // Reuses ControlDefinition from create_template
  };
}

// Response is plain WeComBaseResponse (no new fields)
```

**Update-specific constraints:**
- Caller can only update templates that were created by the same app (self-built or proxy-developed)
- All template creation constraints (control IDs, titles, attendance family, etc.) apply identically
- If the template has a custom print format configured, API modification is blocked (errcode 301115)
- Third-party apps: not supported

**Expected errcodes** (in addition to create_template codes): 301115 — descriptions in §2.8.7.

**Implementation Checklist:**
- Input validation: same as `approval_create_template` PLUS required `template_id: z.string()`
- Constraint: only app-own templates can be updated — surface 301055 verbatim if cross-app access is attempted
- Errors to surface: 301086 / 301087 / 301088 / 301115 (custom-print-format block)
- Otherwise standard pattern

---

#### Tool: `approval_get_template`

Retrieves the full definition of an approval template, including controls, options, and admin-configured extras (option relations, vacation types, statistical columns). This is the primary discovery tool: call it before `approval_apply_event` to understand what `apply_data.contents` must contain.

**Request/Response:**

```typescript
interface GetTemplateRequest {
  template_id: string;
}

// TemplateDetail fields sit at the RESPONSE ROOT — there is NO
// `template_detail` wrapper (verified against live WeCom API 2026-04-23;
// see T-D.11 bugfix). The response shape is effectively:
//   WeComBaseResponse & TemplateDetail
interface TemplateDetail {
  template_names: LangText[];         // NOTE: plural (template_names), NOT template_name as in create/update
  template_content: {
    controls: TemplateControlDefinition[];
  };
}

type GetTemplateResponse = WeComBaseResponse & TemplateDetail;
```

**Read-side vs write-side asymmetry** — the response uses a `TemplateControlDefinition` shape that is NOT identical to `ControlDefinition`:

| Aspect | `ControlDefinition` (write) | `TemplateControlDefinition` (read) |
|--------|----------------------------|------------------------------------|
| Root key | `template_name` | `template_names` |
| Selector option `value` | `LangText` (single object) | `LangText[]` (array) |
| Selector extras | — | `exp_type?: number`, `op_relations?: OptionRelation[]` |
| Table extras | — | `stat_field?: string[]` |
| Vacation extras | (no config) | `vacation_list: { item: VacationItem[] }` |
| Attendance `type` | `3 \| 4 \| 5` | `1 \| 3 \| 4 \| 5` (1=请假, legacy templates) |
| Allowed `control` values | 17 writable types | 18 types (adds `"Formula"` read-only) |

```typescript
// Read-only extras

interface OptionRelation {
  key: string;                        // The selector option key that triggers this relation
  relation_list: Array<{
    related_control_id: string;       // Which control is affected
    action: 1;                        // 1 = show/hide linked control
  }>;
}

interface VacationItem {
  id: number;                         // Vacation type ID
  name: LangText[];                   // Multilingual name
}

// Read-shape selector config (note value array)
interface TemplateSelectorConfig {
  selector: {
    type: "single" | "multi";
    exp_type?: number;
    options: Array<{
      key: string;
      value: LangText[];              // Array form, unlike write which uses single object
    }>;
    op_relations?: OptionRelation[];
  };
}

// Read-shape table config (adds stat_field)
interface TemplateTableConfig {
  table: {
    print_format?: 0 | 1;
    children: TemplateControlDefinition[];
    stat_field?: string[];
  };
}

// Read-shape vacation config (present only on Vacation controls in response)
interface TemplateVacationConfig {
  vacation_list: { item: VacationItem[] };
}

// Read-shape attendance config (type allows 1 in addition to 3/4/5)
interface TemplateAttendanceConfig {
  attendance: {
    type: 1 | 3 | 4 | 5;
    date_range: {
      type: "halfday" | "hour";
      official_holiday?: 0 | 1;
      perday_duration?: number;
    };
  };
}

// Formula is read-only; config shape is not specified by WeCom public docs
interface TemplateFormulaConfig {
  formula?: Record<string, unknown>;
}

// Discriminated union for response controls
type TemplateControlDefinition =
  | { property: ControlProperty & { control: "Text" | "Textarea" | "Number" | "Money" | "PhoneNumber" | "BankAccount" }; config: Record<string, never> }
  | { property: ControlProperty & { control: "Date" }; config: DateConfig }
  | { property: ControlProperty & { control: "Selector" }; config: TemplateSelectorConfig }
  | { property: ControlProperty & { control: "Contact" }; config: ContactConfig }
  | { property: ControlProperty & { control: "Tips" }; config: TipsConfig }
  | { property: ControlProperty & { control: "File" }; config: FileConfig }
  | { property: ControlProperty & { control: "Table" }; config: TemplateTableConfig }
  | { property: ControlProperty & { control: "Location" }; config: LocationConfig }
  | { property: ControlProperty & { control: "RelatedApproval" }; config: RelatedApprovalConfig }
  | { property: ControlProperty & { control: "DateRange" }; config: DateRangeConfig }
  | { property: ControlProperty & { control: "Attendance" }; config: TemplateAttendanceConfig }
  | { property: ControlProperty & { control: "Vacation" }; config: TemplateVacationConfig }
  | { property: ControlProperty & { control: "Formula" }; config: TemplateFormulaConfig };
```

**Permissions and limits:**
- Self-built app: must be in "审批 - 可调用接口的应用" list
- Self-built app secret retrieves only enterprise-custom templates
- Third-party app retrieves only its own added templates
- Rate limit: 600 requests/minute
- Legacy template IDs may look numeric (e.g., `1910324946027731_1688852032423522_...`); new ones are base64-like strings

**Expected errcodes**: 301025, 301026 — descriptions in §2.8.7.

**Handler strategy**: The MCP tool returns the raw `TemplateDetail` as JSON. The LLM is expected to read the structure before generating `apply_data.contents` for `approval_apply_event`.

**Implementation Checklist:**
- Input validation: `template_id: z.string()`
- Preflight: none (this IS the preflight for `approval_apply_event`)
- Response: raw `TemplateDetail` passthrough — read-side uses `TemplateControlDefinition` (distinct from `ControlDefinition`; 18 values including Formula)
- Errors to surface: 301025 / 301026
- Annotation: `readOnlyHint: true`

---

#### Tool: `approval_get_detail`

Returns the complete state of an approval instance: applicant, status, each approval node's history, cc recipients, filled form values, comments, and the full process-list workflow. Rate limit: 600/min.

**Request/Response:**

```typescript
interface GetApprovalDetailRequest {
  sp_no: string;
}

interface GetApprovalDetailResponse {
  info: ApprovalDetail;
}
```

**Top-level `ApprovalDetail`:**

```typescript
interface ApprovalDetail {
  sp_no: string;                      // Approval instance number
  sp_name: string;                    // Template display name (may be multilingual prefixed)
  sp_status: SpStatus;                // Instance status (see enum below)
  template_id: string;
  apply_time: number;                 // Unix timestamp (submit time)

  // applyer and batch_applyer are mutually exclusive
  applyer?: { userid: string; partyid: string };       // Normal single-applicant case
  batch_applyer?: { userid: string };                  // Batch approval case (actual submitter)

  sp_record: SpRecord[];              // Approval node history (one per stage)
  notifyer: { userid: string }[];     // CC recipients
  apply_data: { contents: ControlInstance[] };  // Filled form values
  comments: ApprovalComment[];        // User-added comments (distinct from approver speech)
  process_list?: { node_list: ProcessNode[] };  // New-style expanded workflow tracking
}

// Instance status — 7 values (note: 7=deleted, 10=paid)
type SpStatus =
  | 1    // 审批中 pending
  | 2    // 已通过 approved
  | 3    // 已驳回 rejected
  | 4    // 已撤销 withdrawn
  | 6    // 通过后撤销 revoked after approval
  | 7    // 已删除 deleted
  | 10;  // 已支付 paid
```

**Approval flow (`sp_record[]`) — legacy per-node view:**

```typescript
// Node-level and approver-level share this enum
type SpRecordStatus =
  | 1    // 审批中
  | 2    // 已同意
  | 3    // 已驳回
  | 4    // 已转审
  | 11   // 已退回
  | 12   // 已加签
  | 13;  // 已同意并加签

interface SpRecord {
  sp_status: SpRecordStatus;
  approverattr: 1 | 2;                // 1=或签 (any one approves), 2=会签 (all must approve)
  details: ApproverDetail[];
}

interface ApproverDetail {
  approver: { userid: string };
  speech: string;                     // Approval comment text
  sp_status: SpRecordStatus;
  sptime: number;                     // Action timestamp; 0 means not yet acted
  media_id: string[];                 // Attached media_ids (excludes Drive files; see 获取临时素材)
}
```

**Process list (`process_list.node_list[]`) — new-style workflow tracking, supports handlers:**

```typescript
type ProcessNodeSpStatus =
  | 1    // 审批中
  | 2    // 同意
  | 3    // 驳回
  | 4    // 转审
  | 11   // 退回给指定审批人
  | 12   // 加签
  | 13   // 同意并加签
  | 14   // 办理
  | 15;  // 转交

interface ProcessNode {
  node_type: 1 | 2 | 3;               // 1=审批人, 2=抄送人, 3=办理人
  sp_status: ProcessNodeSpStatus;
  apv_rel: 1 | 2 | 3;                 // 1=会签, 2=或签, 3=依次审批
  sub_node_list: ProcessSubNode[];
}

interface ProcessSubNode {
  userid: string;
  speech: string;
  sp_yj: ProcessNodeSpStatus;         // Same enum as node-level sp_status
  sptime: number;
  media_ids: string[];                // Note: plural "media_ids" (SpRecord uses "media_id")
}
```

**Comments (`comments[]`):**

```typescript
interface ApprovalComment {
  commentUserInfo: { userid: string };
  commenttime: number;                // Unix timestamp
  commentcontent: string;
  commentid: string;                  // Numeric string
  media_id: string[];
}
```

**Form values (`apply_data.contents[]`)** — each item is a `ControlInstance` with a value shape that depends on `control`:

```typescript
interface BaseControlInstance {
  control: ControlType;
  id: string;
  title: LangText[];
  hidden?: 1;                         // Present and = 1 when control is hidden by conditional logic
}

// Discriminated union on property.control
type ControlInstance =
  | (BaseControlInstance & { control: "Text" | "Textarea"; value: TextValue })
  | (BaseControlInstance & { control: "Number"; value: NumberValue })
  | (BaseControlInstance & { control: "Money"; value: MoneyValue })
  | (BaseControlInstance & { control: "Date"; value: DateValue })
  | (BaseControlInstance & { control: "Selector"; value: SelectorValue })
  | (BaseControlInstance & { control: "Contact"; value: ContactMembersValue | ContactDepartmentsValue })
  | (BaseControlInstance & { control: "Tips"; value: TipsValue })
  | (BaseControlInstance & { control: "File"; value: FileValue })
  | (BaseControlInstance & { control: "Table"; value: TableValue })
  | (BaseControlInstance & { control: "Vacation"; value: VacationValue })
  | (BaseControlInstance & { control: "Attendance"; value: AttendanceValue })
  | (BaseControlInstance & { control: "PunchCorrection"; value: PunchCorrectionValue })
  | (BaseControlInstance & { control: "DateRange"; value: DateRangeValue })
  | (BaseControlInstance & { control: "Location"; value: LocationValue })
  | (BaseControlInstance & { control: "RelatedApproval"; value: RelatedApprovalValue })
  | (BaseControlInstance & { control: "Formula"; value: FormulaValue })
  | (BaseControlInstance & { control: "BankAccount"; value: BankAccountValue })
  | (BaseControlInstance & { control: "PhoneNumber"; value: TextValue });  // PhoneNumber uses text shape
```

**Per-control value shapes:**

```typescript
// Text / Textarea / PhoneNumber
interface TextValue { text: string; }

// Number
interface NumberValue { new_number: string; }

// Money
interface MoneyValue { new_money: string; }

// Date (note: `date` wrapper is absent in some legacy responses; fields are top-level)
interface DateValue {
  type: "day" | "hour";
  s_timestamp: string;                // Unix timestamp as string
  timezone_info?: { zone_offset: string; zone_desc: string };  // Only returned when non-UTC+8
}

// Selector — options shown are those user selected, not all template options
interface SelectorValue {
  selector: {
    type: "single" | "multi";
    options: Array<{ key: string; value: LangText[] }>;
  };
}

// Contact — two mutually exclusive shapes based on control `mode`
interface ContactMembersValue {
  members: Array<{ userid: string; name: string }>;
}
interface ContactDepartmentsValue {
  departments: Array<{ openapi_id: string; name: string }>;  // NOTE: openapi_id, NOT departmentid
}

// Tips — same sub_text structure as template, but wrapped under `new_tips` (NOT `tips`)
interface TipsValue {
  new_tips: { tips_content: TipsContentItem[] };   // TipsContentItem defined in create_template section
}

// File
interface FileValue {
  files: Array<{ file_id: string }>;  // media_id; Drive files not retrievable
}

// Table — each "child" is one row containing a list of sub-controls
interface TableValue {
  children: Array<{ list: ControlInstance[] }>;
}

// Vacation (leave) — nested selector (vacation type) + attendance payload
interface VacationValue {
  vacation: {
    selector: {
      type: "single";                 // Fixed for attendance family
      options: Array<{ key: string; value: LangText[] }>;
      exp_type?: number;
    };
    attendance: {
      date_range: {
        type: "hour" | "halfday";
        new_begin: number;
        new_end: number;
        new_duration: number;         // Seconds
      };
      type: 1 | 2 | 3 | 4 | 5;        // 1=请假, 2=补卡, 3=出差, 4=外出, 5=加班
      slice_info?: SliceInfo;
    };
  };
}

// Attendance (business trip / outing / overtime)
interface AttendanceValue {
  attendance: {
    date_range: {
      type: "halfday" | "hour";
      new_begin: number;
      new_end: number;
      new_duration: number;
    };
    type: 1 | 2 | 3 | 4 | 5;
    slice_info?: SliceInfo;
  };
}

// Shared per-day slice info (Vacation/Attendance). Forms before 2020-10-01 don't have this.
interface SliceInfo {
  duration: number;                   // Total seconds
  state: 1 | 2;                       // 1=system-computed, 2=user-modified
  day_items: Array<{
    daytime: number;                  // Unix timestamp of 00:00 of that day
    duration: number;                 // Seconds for this day
  }>;
}

// PunchCorrection (instance-only control)
interface PunchCorrectionValue {
  punch_correction: {
    state: string;                    // Anomaly description, e.g. "上班-未打卡"
    time: number;                     // Correction Unix timestamp
    version: 1 | number;              // 1 = new format (daymonthyear populated)
    daymonthyear: number;             // Unix timestamp of day start (only when version=1)
  };
}

// DateRange (duration control)
interface DateRangeValue {
  date_range: {
    type: "halfday" | "hour";
    new_begin: number;
    new_end: number;
    new_duration: number;
    perday_duration?: number;
    timezone_info?: { zone_offset: string; zone_desc: string };
  };
}

// Location
interface LocationValue {
  location: {
    latitude: string;                 // 6 decimal places
    longitude: string;                // 6 decimal places
    title: string;
    address: string;
    time: number;                     // Selection Unix timestamp
  };
}

// RelatedApproval — list of linked approvals
interface RelatedApprovalValue {
  related_approval: Array<{
    template_names: LangText[];
    sp_status: SpStatus;
    name: string;                     // Submitter name of the linked approval
    create_time: number;
    sp_no: string;                    // Linked approval instance number
  }>;
}

// Formula (computed)
interface FormulaValue {
  formula: { value: string };
}

// BankAccount
interface BankAccountValue {
  bank_account: {
    account_type: 1 | 2;              // 1=corporate, 2=personal
    account_name: string;
    account_number: string;
    remark: string;
    bank: {
      bank_alias: string;
      bank_alias_code: string;
      province: string;
      province_code: number;
      city: string;
      city_code: number;
      bank_branch_name: string;
      bank_branch_id: string;         // 支行联行号
    };
  };
}
```

**Key naming pitfalls** (for LLM/developer reference):
- `applyer` (not `applyUser` or `apply_user_info`)
- `apply_data.contents[].value.new_tips` (instance) vs `config.tips` (template)
- `apply_data.contents[].value.selector.options[].value` is `LangText[]` (array), not `LangText`
- Contact department uses `openapi_id`, not `departmentid`
- `process_list.node_list[].sub_node_list[].media_ids` (plural) vs `sp_record[].details[].media_id` (singular)

**Expected errcodes**: 301025, 301026, 301055 — descriptions in §2.8.7.

**Handler strategy**: The MCP tool returns the raw `GetApprovalDetailResponse` as JSON. LLMs introspect `apply_data.contents[]` to understand filled values, and `sp_record[]` / `process_list` for approval flow.

**Implementation Checklist:**
- Input validation: `sp_no: z.string()`
- Preflight: none
- Response: raw passthrough; LLM navigates via `applyer` / `batch_applyer` / `sp_record[]` / `process_list.node_list[]` / `apply_data.contents[]`
- Read-side CellValue uses `ControlInstance` (18 variants including PunchCorrection / Formula)
- Errors to surface: 301025 / 301026 / 301055
- Annotation: `readOnlyHint: true`

---

#### Tool: `approval_apply_event`

Submits a new approval instance on behalf of a user. Rate limit: 600/min. The submitter (`creator_userid`) must be within the app's visible scope.

**Template restrictions** — the following template types CANNOT be submitted via this API:
- 打卡补卡 (PunchCorrection)
- 调班 (Schedule exchange)

**Control restrictions** — the following controls are auto-populated by the server and MUST be omitted from `apply_data.contents`:
- `Tips` (static display text)
- `Formula` (computed from other controls)
- `PunchCorrection` (instance-only read-only control)

**Request:**

```typescript
interface ApplyEventRequest {
  creator_userid: string;             // Submitter userid (must be in app's visible scope)
  template_id: string;
  use_template_approver: 0 | 1;       // 0=specify via `process`, 1=use admin-configured flow
  choose_department?: number;         // Submitter's department ID; defaults to main_department
  process?: ProcessConfig;            // Required when use_template_approver=0
  apply_data: { contents: ApplyControlInstance[] };
  summary_list: SummaryLine[];        // 1-3 rows displayed on approval card
}

// Approver/CC/Handler flow definition
interface ProcessConfig {
  node_list: ProcessNodeConfig[];
}

interface ProcessNodeConfig {
  type: 1 | 2 | 3;                    // 1=approver, 2=cc recipient, 3=handler
  apv_rel?: 1 | 2 | 3;                // 1=会签, 2=或签, 3=依次审批. Required when type=1 or 3.
  userid: string[];
}

// Summary card rows (max 3). Each text ≤ 20 characters.
interface SummaryLine {
  summary_info: LangText[];
}
```

**Response:**

```typescript
interface ApplyEventResponse {
  sp_no: string;                      // Approval instance number (used to query with approval_get_detail)
}
```

**Form values (`apply_data.contents[]`)** — request uses `ApplyControlInstance`, which is LEANER than the response's `ControlInstance`:

```typescript
interface ApplyControlInstance {
  control: ControlType;               // Cannot be Tips, Formula, or PunchCorrection
  id: string;                         // Must match a control ID from the template
  value: ApplyControlValue;           // Shape discriminated by control
}

type ApplyControlValue =
  | ApplyTextValue                    // Text, Textarea, PhoneNumber
  | ApplyNumberValue                  // Number
  | ApplyMoneyValue                   // Money
  | ApplyDateValue                    // Date
  | ApplySelectorValue                // Selector
  | ApplyContactMembersValue          // Contact (mode=user)
  | ApplyContactDepartmentsValue      // Contact (mode=department)
  | ApplyFileValue                    // File
  | ApplyTableValue                   // Table
  | ApplyDateRangeValue               // DateRange
  | ApplyVacationValue                // Vacation
  | ApplyAttendanceValue              // Attendance
  | ApplyLocationValue                // Location
  | ApplyRelatedApprovalValue         // RelatedApproval
  | ApplyBankAccountValue;            // BankAccount (shape assumed same as response)
```

**Per-control request-side value shapes:**

```typescript
// Text / Textarea / PhoneNumber — Text value cannot contain newlines (Textarea may)
interface ApplyTextValue { text: string; }

// Number
interface ApplyNumberValue { new_number: string; }

// Money
interface ApplyMoneyValue { new_money: string; }

// Date — NOTE: request wraps in `date` key (response is flat)
interface ApplyDateValue {
  date: {
    type: "day" | "hour";
    s_timestamp: string;              // Unix timestamp as string
  };
}

// Selector — options contain ONLY `key` (no value). Keys from approval_get_template.
interface ApplySelectorValue {
  selector: {
    type: "single" | "multi";
    options: Array<{ key: string }>;
  };
}

// Contact — two mutually exclusive shapes
interface ApplyContactMembersValue {
  members: Array<{ userid: string; name: string }>;
}
interface ApplyContactDepartmentsValue {
  departments: Array<{ openapi_id: string; name: string }>;   // openapi_id, NOT departmentid
}

// File — max 6 attachments globally per approval. file_id from 获取临时素材 (media_id).
interface ApplyFileValue {
  files: Array<{
    file_id: string;                  // Required: media_id
    file_name?: string;
    file_size?: number;
    file_type?: string;
    file_url?: string;
  }>;
}

// Table — list must contain ALL sub-controls (use empty values for blanks); cannot be empty.
interface ApplyTableValue {
  children: Array<{ list: ApplyControlInstance[] }>;
}

// DateRange — halfday type requires new_begin/new_end to be exactly 00:00:00 or 12:00:00 of a day
interface ApplyDateRangeValue {
  date_range: {
    type: "halfday" | "hour";
    new_begin: number;                // Unix timestamp
    new_end: number;                  // Unix timestamp
    new_duration: number;             // Seconds
  };
}

// Vacation — key in options must be the VacationItem.id from template's vacation_list
interface ApplyVacationValue {
  vacation: {
    selector: {
      type: "single";                 // Fixed
      options: Array<{
        key: string;                  // VacationItem.id (as string)
        value?: LangText[];           // Optional; server tolerates
      }>;
      exp_type?: number;
    };
    attendance: {
      date_range: {
        type: "hour" | "halfday";
        new_begin: number;
        new_end: number;
        new_duration: number;
      };
      type: 1;                        // Fixed for Vacation
    };
  };
}

// Attendance — type is 1|3|4|5 for apply (NO 2=补卡; that is read-only via PunchCorrection)
interface ApplyAttendanceValue {
  attendance: {
    date_range: {
      type: "halfday" | "hour";
      new_begin: number;              // halfday: must be 00:00:00 or 12:00:00
      new_end: number;                // halfday: must be 00:00:00 or 12:00:00
      new_duration: number;           // Seconds. Omit when slice_info.day_items provides split durations.
    };
    type: 1 | 3 | 4 | 5;              // 1=请假 (but Vacation control preferred), 3=出差, 4=外出, 5=加班
    slice_info?: ApplySliceInfo;      // Optional per-day split; overtime (type=5) span ≤ 7 days
  };
}

// Apply-side slice_info — no `duration`/`state` (those are server-computed on read)
interface ApplySliceInfo {
  day_items: Array<{
    daytime: number;                  // 00:00:00 timestamp of the day (Asia/Shanghai)
    duration: number;                 // Seconds. Multiples: halfday overtime=8640, halfday others=43200, hour=360
  }>;
}

// Location
interface ApplyLocationValue {
  location: {
    latitude: string;                 // 6 decimal places
    longitude: string;                // 6 decimal places
    title: string;
    address: string;
    time: number;                     // Selection Unix timestamp
  };
}

// RelatedApproval — request is simpler than response (just sp_no[])
interface ApplyRelatedApprovalValue {
  related_approval: Array<{ sp_no: string }>;
}

// BankAccount — shape assumed identical to response's BankAccountValue
interface ApplyBankAccountValue {
  bank_account: BankAccountValue["bank_account"];
}
```

**Request/response asymmetries at a glance:**

| Aspect | Request (apply_event) | Response (get_detail) |
|--------|-----------------------|-----------------------|
| Content item | `{ control, id, value }` | `{ control, id, title, hidden?, value }` |
| Date value | `{ date: { type, s_timestamp } }` (wrapped) | `{ type, s_timestamp, timezone_info? }` (flat) |
| Selector options | `[{ key }]` | `[{ key, value: LangText[] }]` |
| RelatedApproval | `[{ sp_no }]` | `[{ sp_no, template_names, sp_status, name, create_time }]` |
| Attendance `type` | 1, 3, 4, 5 | 1, 2, 3, 4, 5 (adds 2=补卡) |
| SliceInfo | `{ day_items }` only | `{ day_items, duration, state }` |
| Tips | Omitted (server-filled) | `{ new_tips: { tips_content } }` |
| Formula | Omitted (server-computed) | `{ formula: { value } }` |
| PunchCorrection | Not submittable | Returned as-is |
| File | `{ file_id, file_name?, file_size?, file_type?, file_url? }` | `{ file_id }` only |

**Submission constraints:**
- Required controls in the template must have non-empty values
- `summary_list`: 1-3 rows; each `summary_info[].text` ≤ 20 chars; `lang: "zh_CN" \| "en"`
- `process.node_list[].apv_rel` required when `type=1` (approver) or `type=3` (handler)
- `apply_data.contents[].value.files` globally capped at 6 files per approval
- Table `children[].list` must include every sub-control defined in the template (use empty values for blanks)
- Overtime (`Attendance.type=5`) time span ≤ 7 days
- Attendance halfday: `new_begin` and `new_end` must be exactly `00:00:00` or `12:00:00` Unix timestamps of a day
- SliceInfo `day_items[].duration` multiples: halfday overtime=8640s, halfday others=43200s, hour=360s

**Expected errcodes**: 301025, 301055, 301056, 301057, 301079 — descriptions in §2.8.7.

**Handler strategy**: The MCP tool returns `{ sp_no }` on success. The LLM is expected to call `approval_get_template` first to fetch control IDs/keys, then construct `apply_data.contents[]` matching the request-side shape.

**Approval workflow chain:**

```
approval_get_template(template_id)
      ↓
    [controls, options, vacation_list, ...]
      ↓
approval_apply_event(creator_userid, template_id, apply_data, ...)
      ↓
    { sp_no }
      ↓
approval_get_detail(sp_no)  ← poll status periodically
      ↓
    { info: ApprovalDetail }
```

The LLM should thread `template_id` from `get_template` into `apply_event`, then persist the returned `sp_no` for subsequent `get_detail` polls. `approval_list_instances` is an alternative for enumeration-based polling (filter by template_id / creator / time range).

**Implementation Checklist:**
- Input validation: `ApplyControlValueSchema` discriminated union; reject unknown control types
- Preflight: `approval_get_template` to resolve control IDs, option keys, vacation_list IDs
- Forbidden controls in request: `Tips`, `Formula`, `PunchCorrection` (server-computed or read-only)
- Attendance halfday: align `new_begin`/`new_end` to 00:00 or 12:00 via `alignToHalfDay` (§2.8.6)
- Summary validation: 1-3 rows, each text ≤ 20 chars
- Errors to surface: 301025 / 301055 / 301056 / 301057 / 301079
- Annotation: none (write)

---

#### Tool: `approval_list_instances`

Batch-queries approval instance numbers (`sp_no`) within a time window, with optional filters on template, applicant, department, status, and category. Returns up to 100 per call; paginate with `new_cursor`. Rate limit: 600/min. This is the recommended discovery endpoint; the legacy `cursor`/`next_cursor` pagination fields are deprecated — use `new_cursor`/`new_next_cursor`.

**Request/Response:**

```typescript
interface GetApprovalInfoRequest {
  starttime: string;                  // Unix timestamp (seconds) as string. Submit time lower bound.
  endtime: string;                    // Unix timestamp (seconds) as string. Upper bound. Span ≤ 31 days.
  new_cursor: string;                 // Pagination cursor. Empty string on first call.
  size: number;                       // 1..100, default 100
  filters?: ApprovalFilter[];         // Optional filter conjunction
}

interface ApprovalFilter {
  key: ApprovalFilterKey;
  value: string;                      // Filter value (see per-key formats below)
}

type ApprovalFilterKey =
  | "template_id"                     // value = template ID
  | "creator"                         // value = applicant userid
  | "department"                      // value = department ID (as string). Multiple allowed.
  | "sp_status"                       // value = SpStatus numeric literal as string ("1","2","3","4","6","7","10")
  | "record_type";                    // value = RecordType numeric literal as string ("1".."9")

// Template category filter (only effective for instances submitted after 2021-05-31)
type RecordType =
  | 1    // 请假
  | 2    // 打卡补卡
  | 3    // 出差
  | 4    // 外出
  | 5    // 加班
  | 6    // 调班
  | 7    // 会议室预定
  | 8    // 退款审批
  | 9;   // 红包报销审批

interface GetApprovalInfoResponse {
  sp_no_list: string[];               // Instance numbers matching the filter
  new_next_cursor?: string;           // Absent when pagination is exhausted
}
```

**Filter semantics:**
- Different filter keys are AND-combined (e.g., `template_id=X AND creator=Y`)
- Repeated entries with the same key are OR-combined, but **only `department` officially supports multiple values**; other keys should appear at most once
- Example: `[{ key: "department", value: "1" }, { key: "department", value: "2" }, { key: "sp_status", value: "1" }]` means `(department=1 OR department=2) AND sp_status=1`

**Pagination & scope:**
- Self-built apps only return instances submitted by users within the app's visible scope; returned `sp_no_list.length` may be less than `size` even when more pages exist — always page by `new_next_cursor`, not by count
- Pagination is exhausted when the response omits `new_next_cursor` (not when `sp_no_list` is empty)

**Constraints:**
- `endtime > starttime`; `endtime - starttime ≤ 31 days` in seconds (2_678_400)
- `size` hard cap 100
- `record_type` filter only works for instances submitted on or after 2021-05-31

**Expected errcodes**: 301025, 301026, 301055, 301112 — descriptions in §2.8.7.

**Handler strategy**: The MCP tool returns `GetApprovalInfoResponse` as JSON. The LLM paginates by checking `new_next_cursor` and calling the tool again with the updated cursor. Follow up with `approval_get_detail` to fetch each instance's full data.

**Implementation Checklist:**
- Input validation: `endtime > starttime`, span ≤ 31 days (2_678_400 seconds); `size: z.number().int().min(1).max(100)`
- Pagination: cursor-based (`new_cursor`/`new_next_cursor`); `paginateAllCursor` from §2.8.1 available if full enumeration needed
- Filter validation: `ApprovalFilterKey` enum; `record_type` values 1-9 (§4.2)
- Follow-up: each returned `sp_no` → `approval_get_detail` for full record
- Errors to surface: 301025 / 301026 / 301055 / 301112 (range too wide)
- Annotation: `readOnlyHint: true`

---

#### API Functions

```typescript
interface ApprovalApi {
  applyEvent(params: ApplyEventRequest): Promise<ApplyEventResponse>;
  getApprovalDetail(params: GetApprovalDetailRequest): Promise<GetApprovalDetailResponse>;
  getApprovalInfo(params: GetApprovalInfoRequest): Promise<GetApprovalInfoResponse>;
}

interface TemplateApi {
  getTemplateDetail(params: GetTemplateRequest): Promise<TemplateDetail>;
  createTemplate(params: CreateTemplateRequest): Promise<CreateTemplateResponse>;
  updateTemplate(params: UpdateTemplateRequest): Promise<WeComBaseResponse>;
}
```

---

### §4.3 Drive Module

**Base URL**: `https://qyapi.weixin.qq.com/cgi-bin/wedrive`
**Status**: Done (21 tools renamed from `wecom_*` to `drive_*`; T-B.24 integration pending live creds)
**Deprecation note**: The `userid` parameter has been deprecated by WeCom across all Drive endpoints. Identity is inferred from the access token. Do NOT include `userid` in any Drive API calls or tool schemas.

#### Tools (21)

**Space tools (5):**

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `drive_create_space` | `space_create` | Create a new Drive space (auto-injects admin as space admin). **Write-through**: caches `spaceid + space_name + created_at`. | — |
| `drive_get_space_info` | `new_space_info` | Get space info including members, permissions, and secure settings. **Write-through**: opportunistic cache upsert with fetched metadata. | `readOnlyHint` |
| `drive_rename_space` | `space_rename` | Rename a Drive space. **Write-through**: updates cached `space_name`. | — |
| `drive_dismiss_space` | `space_dismiss` | Delete a Drive space (irreversible). **Auto-evicts** from cache on success (server really deleted it; unlike approval templates where eviction is manual). | `destructiveHint` |
| `drive_evict_space_cache` | (local — no API call) | Remove a space entry from the LOCAL MCP cache. Use only if the cache is somehow out of sync (e.g. a space was dismissed outside this MCP instance). | `destructiveHint` |

**File tools (8):**

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `drive_list_files` | `file_list` | List files in a folder (paginated) | `readOnlyHint` |
| `drive_get_file_info` | `file_info` | Get file metadata | `readOnlyHint` |
| `drive_download_file` | `file_download` | Get temporary download URL | `readOnlyHint` |
| `drive_create_file` | `file_create` | Create folder/doc/sheet/slides | — |
| `drive_upload_file` | `file_upload` | Upload small file (base64) | — |
| `drive_rename_file` | `file_rename` | Rename a file or folder | — |
| `drive_move_file` | `file_move` | Move files to another folder | — |
| `drive_delete_file` | `file_delete` | Delete files (irreversible) | `destructiveHint` |

**Permission tools (9):**

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `drive_add_space_acl` | `space_acl_add` | Add members/departments to space | — |
| `drive_delete_space_acl` | `space_acl_del` | Remove members/departments from space | `destructiveHint` |
| `drive_update_space_setting` | `space_setting` | Configure space security settings | — |
| `drive_share_space` | `space_share` | Get space share/invite URL | `readOnlyHint` |
| `drive_add_file_acl` | `file_acl_add` | Add file-level permission entries | — |
| `drive_delete_file_acl` | `file_acl_del` | Remove file-level permission entries | `destructiveHint` |
| `drive_get_file_permission` | `get_file_permission` | Get file permission and security info | `readOnlyHint` |
| `drive_update_file_setting` | `file_setting` | Configure file sharing scope | — |
| `drive_share_file` | `file_share` | Get file share URL | `readOnlyHint` |

#### Resources (4)

| Name | URI Template | Backing | Description |
|------|-------------|---------|-------------|
| `drive-spaces-list` | `wecom-drive://spaces` | local cache | List of spaces this MCP has observed (created/fetched/renamed through its tools). Per-corp scope. |
| `space-info` | `wecom-drive://spaces/{spaceid}` | live API | Space info and membership |
| `file-list` | `wecom-drive://spaces/{spaceid}/files/{fatherid}` | live API | File listing in a folder |
| `file-info` | `wecom-drive://files/{fileid}` | live API | File metadata |

**Cache schema** (`~/.wecom-mcp/<corp_id>/drive-spaces.json`, one object keyed by `spaceid`):
- `spaceid` — required
- `space_name` — latest observed name (from create payload or fetched info)
- `created_at` — Unix ms, set on first `recordCreate`
- `last_fetched_at` — Unix ms, set/refreshed on `recordFetch`
- `snapshot?` — full `drive_get_space_info` response body (populated only on fetch)

#### Prompts (3)

| Name | Arguments | Description |
|------|-----------|-------------|
| `organize-space` | `spaceid` | Generate plan to organize files in a space |
| `share-file` | `fileid` | Step-by-step file sharing guide |
| `audit-permissions` | `spaceid` | Permission audit report for a space |

#### Shared Types (Space/File/Permission)

```typescript
// Member or department permission entry. Used in space creation, space ACLs, and file ACLs.
// NOTE: `userid` here identifies a permission subject (not a request-level identity parameter).
interface AuthInfo {
  type: 1 | 2;                        // 1=member (user), 2=department
  userid?: string;                    // Required when type=1
  departmentid?: number;              // Required when type=2 (uint32 range)
  auth: number;                       // Permission level; see below
}

// Documented write-side auth values:
//   1 = download only
//   4 = preview only (Professional edition only)
//   7 = space admin (member-only, max 3 admins per space)
// Read-side responses may return additional integer values (e.g., 2, 3) set via the UI.
// Spec treats `auth` as `number` to avoid over-constraining; clients should accept any integer.
```

---

#### Tool: `drive_create_space`

**Request/Response:**

```typescript
interface SpaceCreateRequest {
  space_name: string;
  auth_info?: AuthInfo[];             // Initial members; admin auto-injection logic lives in the tool handler
  space_sub_type?: 0;                 // 0 = standard (currently the only supported value)
}

interface SpaceCreateResponse extends WeComBaseResponse {
  spaceid: string;
}
```

**Tool behavior**: When `WECOM_ADMIN_USERID` is configured, the tool auto-injects `{ type: 1, userid: <admin>, auth: 7 }` into `auth_info` if not already present. This ensures the admin has space-admin rights on new spaces.

**Constraints:**
- `auth_info[].auth: 7` is member-only; max 3 admins per space
- `auth_info[].auth: 4` requires Professional edition
- Top-level `userid` parameter is NOT accepted (identity inferred from access token)

**Implementation Checklist:**
- Input validation: `AuthInfoSchema` (§2.9 auth.ts); `validateAuthValue(auth, AUTH_ALLOWED_SPACE_CREATE)` for each auth_info entry
- Handler pre-processing: auto-inject admin entry if `config.adminUserid` set and not already in list
- `space_sub_type` currently only accepts 0 — use `z.literal(0).optional()`
- Errors to surface: 40203 (deprecated parameter) if `userid` leaked into request
- Annotation: none (write)

---

#### Tool: `drive_get_space_info`

Uses the **newer `new_space_info` endpoint** (not the legacy `space_info` endpoint), which returns the extended secure-settings object in addition to membership info.

**Request/Response:**

```typescript
interface SpaceInfoRequest {
  spaceid: string;
}

interface SpaceInfoResponse extends WeComBaseResponse {
  space_info: {
    spaceid: string;
    space_name: string;
    auth_list: {
      auth_info: AuthInfo[];          // Current member/department permissions
      quit_userid: string[];          // Users whose individual permission was revoked (self-exit or removed)
                                      // while their department still has space access — inconsistent-state users
    };
    space_sub_type: 0;                // Currently always 0 (standard)
    secure_setting: SpaceSecureSetting;
  };
}

// Complete space security state. Some fields are API-writable (see space_setting),
// some are UI/admin-only (e.g., add_member_only_admin, create_file_only_admin).
interface SpaceSecureSetting {
  enable_watermark: boolean;                      // Watermark (Pro only)
  add_member_only_admin: boolean;                 // UI-only: only admins can add members
  enable_share_url: boolean;                      // Whether invite-link sharing is enabled
  share_url_no_approve: boolean;                  // Joining via link bypasses approval
  share_url_no_approve_default_auth: ShareUrlAuth;// Default permission for no-approve joiners
  enable_share_external: boolean;                 // Whether external sharing is enabled
  enable_share_external_admin: boolean;           // Admin-only external share control
  enable_space_add_external_member: boolean;      // Whether external members can join space
  enable_space_add_external_member_admin: boolean;// Admin-only external-member control
  enable_confidential_mode: boolean;              // Confidential mode
  default_file_scope: 1 | 2;                      // Default file visibility: 1=members only, 2=corp-wide
  create_file_only_admin: boolean;                // UI-only: only admins can create files
}

// Permission levels for invite-link default auth (superset of AuthInfo.auth)
type ShareUrlAuth =
  | 1      // 仅下载 download only
  | 2      // 可编辑 editable
  | 4      // 仅预览 preview only
  | 5      // 可上传下载 upload + download
  | 200;   // 自定义 custom
```

**Implementation Checklist:**
- Endpoint: `new_space_info` (NOT legacy `space_info`)
- Input validation: `spaceid: z.string()`
- Read-side auth values may include any integer (not restricted to 1/4/7) — do NOT use strict `z.enum` on response `auth`
- Annotation: `readOnlyHint: true`

---

#### Tool: `drive_rename_space`

**Request/Response:**

```typescript
interface SpaceRenameRequest {
  spaceid: string;
  space_name: string;                 // New name
}

// Response is plain WeComBaseResponse (no additional fields)
```

**Implementation Checklist:** Standard pattern. Input: `spaceid`, `space_name: z.string().min(1)`.

---

#### Tool: `drive_dismiss_space`

**Request/Response:**

```typescript
interface SpaceDismissRequest {
  spaceid: string;
}

// Response is plain WeComBaseResponse
```

**Behavior**: Irreversible. All files and membership data are removed. Tool must carry `destructiveHint: true`.

**Implementation Checklist:**
- Input: `spaceid`
- Annotation: `destructiveHint: true`

---

#### Shared File Types

```typescript
// File types across list/info/rename/move responses.
// Different endpoints enumerate different subsets (documented per-tool below).
type FileType =
  | 1      // 文件夹 folder
  | 2      // 文件 file (regular upload)
  | 3      // 微文档·文档 WeDoc document
  | 4      // 微文档·表格 WeDoc spreadsheet
  | 5      // 微文档·收集表 WeDoc form
  | 6;     // 微文档·幻灯片 WeDoc slides (appears in rename/move/info responses; file_list docs omit it)

type FileStatus =
  | 1      // 正常 normal
  | 2;     // 删除 deleted

// Basic file/folder metadata returned by list and info endpoints.
// NOTE: Historically this type included create_userid/update_userid; those fields
// are NOT returned by the current WeCom API (consistent with the broader userid-deprecation).
interface FileItem {
  fileid: string;
  file_name: string;
  spaceid: string;
  fatherid: string;                   // Parent folder fileid; equals spaceid for root
  file_size: number;                  // uint64
  ctime: number;                      // uint64 Unix timestamp
  mtime: number;                      // uint64 Unix timestamp
  file_type: FileType;
  file_status: FileStatus;
  sha: string;
  md5: string;
  url?: string;                       // Access link — returned ONLY for WeDoc types (3/4/5/6)
}
```

---

#### Tool: `drive_list_files`

Lists files and subfolders directly under a folder. Paginated — does NOT recurse.

**Request/Response:**

```typescript
interface FileListRequest {
  spaceid: string;                    // Required
  fatherid: string;                   // Required. Root folder = spaceid (NOT empty string).
  sort_type: FileSortType;            // Required
  start: number;                      // Required. First call: 0. Subsequent: use prior response's next_start
  limit: number;                      // Required. Max 1000.
}

type FileSortType =
  | 1      // name ascending
  | 2      // name descending
  | 3      // size ascending
  | 4      // size descending
  | 5      // mtime ascending
  | 6;     // mtime descending

interface FileListResponse extends WeComBaseResponse {
  has_more: boolean;                  // true = more pages available
  next_start: number;                 // Cursor for next call
  file_list: {
    item: FileItem[];
  };
}
```

**Pagination**: repeat with `start = next_start` until `has_more === false`. Unlike approval listing, pagination uses a numeric offset (not an opaque cursor string).

**Implementation Checklist:**
- Input: all 5 fields REQUIRED (no `.optional()` despite defaults suggested in docs); `limit: z.number().int().min(1).max(1000)`; `sort_type: z.enum([1,2,3,4,5,6])`; `fatherid = spaceid` for root
- Pagination: offset-based; `paginateAll` helper available for full enumeration
- Annotation: `readOnlyHint: true`

---

#### Tool: `drive_get_file_info`

Returns metadata for a single file or folder.

**Request/Response:**

```typescript
interface FileInfoRequest {
  fileid: string;
}

interface FileInfoResponse extends WeComBaseResponse {
  file_info: FileItem;                // Full FileItem; `url` present for WeDoc types (3/4/5/6)
}
```

**Implementation Checklist:** Standard pattern + `readOnlyHint`. `file_type` in response may be 1-6; `url` present only for WeDoc (3/4/5/6).

---

#### Tool: `drive_download_file`

Returns a temporary download URL for a regular file. **Only `file_type=2` (regular files) are downloadable** — folders and WeDoc types (3/4/5/6) cannot be downloaded through this endpoint. For WeDoc, use the `url` field from `file_info` / `file_list`.

**Request/Response:**

```typescript
interface FileDownloadRequest {
  fileid: string;                     // Regular-file fileid only
  // selected_ticket (JSAPI integration) is NOT exposed by the MCP tool.
  // See "JSAPI ticket" note below.
}

interface FileDownloadResponse extends WeComBaseResponse {
  download_url: string;               // Expires in 2 hours
  cookie_name: string;                // Required cookie name for GET download_url
  cookie_value: string;                // Required cookie value
}
```

**Client download flow**: perform a GET request to `download_url` with an HTTP cookie `<cookie_name>=<cookie_value>`. The URL and cookie are valid for 2 hours.

**Implementation Checklist:**
- Input: `fileid: z.string()` — WeDoc types (3/4/5/6) rejected by WeCom; cannot validate client-side without preflight
- Response: 2-hour expiration on download_url; include in handler response so LLM knows about TTL
- Annotation: `readOnlyHint: true`

---

#### Tool: `drive_create_file`

Creates a new folder or WeDoc document. Uploading a regular file is a separate operation (`drive_upload_file`).

**Request/Response:**

```typescript
interface FileCreateRequest {
  spaceid: string;
  fatherid: string;                   // Parent folder fileid; use spaceid for root
  file_type: FileCreateType;          // Restricted subset of FileType — see below
  file_name: string;                  // ≤ 255 chars (Chinese characters count as 2)
}

// file_create only accepts these types. Regular files (2) must be created via file_upload.
// Types 5 (form), 6 (slides) are not creatable through this endpoint per current docs.
type FileCreateType =
  | 1      // 文件夹 folder
  | 3      // 文档 document
  | 4;     // 表格 spreadsheet

interface FileCreateResponse extends WeComBaseResponse {
  fileid: string;
  url?: string;                       // Access URL — returned ONLY for WeDoc types (3/4)
}
```

**Implementation Checklist:**
- Input: `file_type: z.enum([1, 3, 4])` (folder/doc/sheet only — cannot create via this endpoint: file=2, form=5, slides=6, smartsheet=10)
- `file_name` ≤ 255 chars (Chinese = 2 chars each)
- **Note vs `doc_create`**: does NOT return a `docid`. Files created here CANNOT be edited via Doc APIs. For API-manageable docs, use `doc_create` instead.
- Annotation: none (write)

---

#### Tool: `drive_upload_file`

Uploads a single file ≤ 10 MB as base64 content. **Chunked upload is intentionally NOT exposed** as MCP tools — its 3-endpoint flow (`file_upload_init` → `file_upload_part` → `file_upload_finish`) requires client-side cumulative SHA-1 state computation across chunks, which is not practical for AI-driven orchestration. Files larger than 10 MB are out of scope for this MCP server.

**Request/Response:**

```typescript
interface FileUploadRequest {
  spaceid: string;                    // Required (selected_ticket JSAPI alternative not exposed)
  fatherid: string;                   // Parent folder fileid; use spaceid for root
  file_name: string;                  // ≤ 255 chars (Chinese characters count as 2)
  file_base64_content: string;        // Base64-encoded file content WITHOUT data-URI prefix. ≤ 10 MB.
}

interface FileUploadResponse extends WeComBaseResponse {
  fileid: string;
}
```

**Constraint**: `file_base64_content` must be raw base64, NOT a data URI (e.g., `data:application/octet-stream;base64,...` is rejected — strip the prefix).

**Implementation Checklist:**
- Input: `file_base64_content` ≤ 10 MB raw base64 (no data-URI prefix); `file_name` ≤ 255 chars
- Chunked upload (`file_upload_init` / `_part` / `_finish`) intentionally NOT exposed — for >10 MB files, surface an informative error to the LLM
- JSAPI `selected_ticket` NOT exposed — MCP always uses explicit `spaceid`/`fatherid`
- Annotation: none (write)

---

#### Tool: `drive_rename_file`

Renames a file or folder. Returns the updated `FileItem` minus `url` (not included in rename response even for WeDoc types).

**Request/Response:**

```typescript
interface FileRenameRequest {
  fileid: string;
  new_name: string;                   // ≤ 255 chars
}

interface FileRenameResponse extends WeComBaseResponse {
  file: Omit<FileItem, "url">;        // Full metadata of the renamed file; no `url` field
}
```

**Implementation Checklist:** Standard pattern. `new_name` ≤ 255 chars. Response `file` omits `url` even for WeDoc types (use `drive_get_file_info` to refresh URL afterward if needed).

---

#### Tool: `drive_move_file`

Moves one or more files/folders to a new parent folder. Batch-capable.

**Request/Response:**

```typescript
interface FileMoveRequest {
  fatherid: string;                   // Destination folder fileid; use spaceid for root
  replace?: boolean;                  // true=overwrite name collisions, false=auto-rename as "xxx(1).ext"
  fileid: string[];                   // File(s) to move
}

interface FileMoveResponse extends WeComBaseResponse {
  file_list: {
    item: Array<Omit<FileItem, "url">>;  // Each moved file's post-move metadata; no `url`
  };
}
```

**Implementation Checklist:**
- Input: `fileid: z.array(z.string()).min(1)`; `fatherid` = destination (use spaceid for root)
- No documented batch cap; client may still want to chunk very large lists defensively
- `replace` default behavior documented as false → auto-rename on collision
- Annotation: none (write; atomic per file but not per batch)

---

#### Tool: `drive_delete_file`

Deletes one or more files/folders. Batch-capable. **Destructive** — folder deletion cascades into contents.

**Request/Response:**

```typescript
interface FileDeleteRequest {
  fileid: string[];                   // One or more fileids
}

// Response is plain WeComBaseResponse
```

**Implementation Checklist:**
- Input: `fileid: z.array(z.string()).min(1)`
- Cascades into folder contents — LLM should confirm with user before bulk deletes
- Annotation: `destructiveHint: true`

---

#### JSAPI Ticket Note

Several Drive upload/download endpoints (`file_upload`, `file_upload_init`, `file_download`) support a `selected_ticket` parameter returned by WeCom's file-picker JSAPI. This is a client-app integration scenario — **the MCP tools intentionally do NOT expose `selected_ticket`** since MCP servers operate server-side without access to the JSAPI picker flow. Callers always provide explicit `spaceid`/`fatherid`/`fileid`.

---

#### Tool: `drive_add_space_acl`

Adds one or more members/departments to a space's permission list. All `auth_info[]` entries are REQUIRED (no optional fields).

**Request/Response:**

```typescript
interface SpaceAclAddRequest {
  spaceid: string;
  auth_info: AuthInfo[];              // Required, at least one entry
}

// Response is plain WeComBaseResponse
```

**Auth value restriction — differs from `space_create`:**

| Endpoint | Allowed `auth` values |
|----------|----------------------|
| `drive_create_space` | 1 (download), 4 (preview, Pro-only), 7 (admin) |
| `drive_add_space_acl` | **1, 7 only** — preview (4) is NOT grantable via ACL |

- `auth: 7` (space admin) subject to a **total** cap of 3 admins per space, counting any existing admins plus new ones added in this call. Department subjects cannot be admins.
- When `type=1`, `userid` is required. When `type=2`, `departmentid` is required.

**Implementation Checklist:**
- Input: `validateAuthValue(auth, AUTH_ALLOWED_SPACE_ACL_ADD)` — `auth ∈ {1, 7}`; `auth=4` (preview) NOT allowed here (only in space_create)
- XOR per entry: `xorRefinement(['userid', 'departmentid'])`; `departmentid` cannot have `auth=7`
- Admin cap: preflight via `drive_get_space_info` to count existing admins
- Annotation: none (write)

---

#### Tool: `drive_delete_space_acl`

Removes one or more members/departments from a space's permission list. Does NOT take `auth` — removal is total, not a level change.

**Request/Response:**

```typescript
interface SpaceAclDelRequest {
  spaceid: string;
  auth_info: SpaceAclDelEntry[];      // Required, at least one entry
}

// NOTE: no `auth` field — this is a different shape from AuthInfo
interface SpaceAclDelEntry {
  type: 1 | 2;
  userid?: string;                    // Required when type=1
  departmentid?: number;              // Required when type=2
}

// Response is plain WeComBaseResponse
```

**Implementation Checklist:**
- Input: each entry validated by `xorRefinement(['userid', 'departmentid'])` per §2.8.3
- Response: `destructiveHint: true`
- Recovery: no rollback — deleting then re-adding via `drive_add_space_acl` is the fix for accidents

---

#### Tool: `drive_update_space_setting`

Updates security/sharing settings for a space. **Can only update spaces created by the same app.** All fields except `spaceid` are optional — omitted fields retain their prior value.

**Request/Response:**

```typescript
interface SpaceSettingRequest {
  spaceid: string;
  enable_watermark?: boolean;                     // Pro-only. Omit to keep prior value.
  enable_confidential_mode?: boolean;             // Confidential mode
  share_url_no_approve?: boolean;                 // Whether link-joiners bypass approval
  share_url_no_approve_default_auth?: ShareUrlAuth; // Default permission: 1|2|4|5|200
  default_file_scope?: 1 | 2;                     // 1=members only, 2=corp-wide
  ban_share_external?: boolean;                   // Whether to prohibit sharing externally
}

// Response is plain WeComBaseResponse
```

**UI-only settings (NOT writable via this endpoint)**: `add_member_only_admin`, `create_file_only_admin`, `enable_share_url`, `enable_share_external`, `enable_share_external_admin`, `enable_space_add_external_member`, `enable_space_add_external_member_admin`. These appear in `SpaceSecureSetting` (read-only) but must be configured in the WeCom admin console.

**Implementation Checklist:**
- Input: PATCH semantics — all fields optional (`Partial<>`); omitted fields retain prior value
- `share_url_no_approve_default_auth: z.enum([1,2,4,5,200])`
- Only operates on spaces created by this app
- `enable_watermark=true` on Standard edition → 640016 (catalogued); surface to LLM verbatim
- Annotation: none (write)

---

#### Tool: `drive_share_space`

Returns the invitation/share URL for joining a space. Requires that `enable_share_url` is true in the space's `secure_setting` (configured via admin UI, not API).

**Request/Response:**

```typescript
interface SpaceShareRequest {
  spaceid: string;
}

interface SpaceShareResponse extends WeComBaseResponse {
  space_share_url: string;            // Singular: share_url, NOT share_urls
}
```

**Implementation Checklist:** Standard pattern + `readOnlyHint`. Response field is `space_share_url` (with `space_` prefix; differs from `drive_share_file`'s `share_url`).

---

#### Tool: `drive_add_file_acl`

Adds member/department permissions on a single file. **Scope is far narrower than space ACL**: only one auth value is supported, and the `type`/`departmentid` fields are marked as deprecated by WeCom (future direction is userid-only file permissions).

**Request/Response:**

```typescript
interface FileAclAddRequest {
  fileid: string;
  auth_info: FileAclEntry[];          // Required, at least one entry
}

interface FileAclEntry {
  type: 1 | 2;                        // DEPRECATED by WeCom (后续将废弃). Still required today.
  userid: string;                     // Doc marks as required unconditionally
                                      // (even when type=2 — reflects the userid-only direction)
  departmentid?: number;              // DEPRECATED. Required today when type=2.
  auth: 1;                            // Only value 1 is accepted — "仅下载（仅浏览）"
}

// Response is plain WeComBaseResponse
```

**Auth value restriction — differs from both space_create and space_acl_add:**

| Endpoint | Allowed `auth` values | Meaning |
|----------|----------------------|---------|
| `drive_create_space` | 1, 4, 7 | download / preview (Pro) / admin |
| `drive_add_space_acl` | 1, 7 | download / admin |
| `drive_add_file_acl` | **1 only** | download-and-preview (single read-only tier) |

Unlike space ACL, file-level `auth=1` means "read-only" (both download and preview allowed); there is no separate preview-only level. Admin (7) is a space-level concept and has no file-level equivalent.

**Deprecation direction**: `type` and `departmentid` are documented as "后续将废弃" — implementations should expect a future API revision that drops department-level file permissions entirely in favor of userid-only entries.

**Implementation Checklist:**
- Input: `auth: z.literal(1)` — only `1` accepted (far narrower than space ACLs)
- `type` / `departmentid` still required today despite DEPRECATED marking — use `deprecatedFieldsWarning(['type', 'departmentid'], 'Future API: userid-only file permissions')` for console.warn on use
- Annotation: none (write)

---

#### Tool: `drive_delete_file_acl`

Removes member/department permissions from a file. Mirrors `file_acl_add` minus the `auth` field.

**Request/Response:**

```typescript
interface FileAclDelRequest {
  fileid: string;
  auth_info: FileAclDelEntry[];       // Required, at least one entry
}

interface FileAclDelEntry {
  type: 1 | 2;                        // DEPRECATED by WeCom (后续将废弃)
  userid: string;                     // Required unconditionally per docs
  departmentid?: number;              // DEPRECATED. Required today when type=2.
}

// Response is plain WeComBaseResponse
```

**Implementation Checklist:**
- Same deprecation warning strategy as `drive_add_file_acl`
- Annotation: `destructiveHint: true`

---

#### Tool: `drive_update_file_setting`

Sets a file's share-scope and permission tier. Distinct from `file_secure_setting` (watermark-only; NOT exposed as MCP tool — see note below).

**Request/Response:**

```typescript
interface FileSettingRequest {
  fileid: string;
  auth_scope: FileAuthScope;          // Required
  auth?: 1 | 4;                       // Optional; omitted = keep prior value
}

type FileAuthScope =
  | 1      // 指定人 specific people only
  | 2      // 企业内 corporate-internal
  | 3      // 企业外 corporate-external
  | 4      // 企业内需管理员审批 corporate-internal with admin approval (only if an admin exists)
  | 5;     // 企业外需管理员审批 corporate-external with admin approval (only if an admin exists)

// auth value semantics depend on file type:
//   Regular file (file_type=2):  1 = view + download,  4 = preview only (Pro-only)
//   WeDoc (file_type=3/4/5/6):   1 only (view + download). Preview-only is not available for WeDoc.
```

**Constraint**: `auth_scope: 4 | 5` can only be set when the file/space has a configured admin. Omitting `auth` retains the prior permission tier — useful when changing only the scope.

**Implementation Checklist:**
- Input: `auth_scope: z.enum([1,2,3,4,5])`; `auth: z.enum([1,4]).optional()`
- `auth=4` only valid for regular files (file_type=2), rejected for WeDoc — LLM should know file_type first
- `auth_scope=4|5` requires existing admin — preflight via `drive_get_file_permission` to check
- Annotation: none (write)

---

#### Tool: `drive_share_file`

Returns a shareable URL for a file. Access is governed by whatever `auth_scope` the file has (via `file_setting`).

**Request/Response:**

```typescript
interface FileShareRequest {
  fileid: string;
}

interface FileShareResponse extends WeComBaseResponse {
  share_url: string;                  // Singular share_url (no "s", unlike space_share_url)
}
```

**Implementation Checklist:** Standard pattern + `readOnlyHint`. Response field name `share_url` (no `file_` prefix; differs from space_share_url).

---

#### Tool: `drive_get_file_permission`

Returns the full permission state of a file or folder: share-range config, security settings, inherited permissions, per-member ACL, and watermark config.

**Request/Response:**

```typescript
interface FilePermissionRequest {
  fileid: string;
}

interface FilePermissionResponse extends WeComBaseResponse {
  share_range: FileShareRange;
  secure_setting: FileSecureSetting;
  inherit_father_auth: {
    auth_list: FileAclEntry[];        // Permissions inherited from parent folder
    inherit: boolean;                 // Whether parent-folder inheritance is currently enabled
  };
  file_member_list?: FileAclEntry[];  // Returned when fileid is a FILE: folder members + other grants
  member_list?: FileAclEntry[];       // Returned when fileid is a FOLDER: folder members
  co_auth_list?: FileAclEntry[];      // Department-shared list (only when department-sharing is configured)
  watermark: FileWatermark;
}

interface FileShareRange {
  enable_corp_internal: boolean;
  corp_internal_auth: number;         // Known: 1=view+download, 4=preview-only (Pro), 255=no-permission-or-approval-required
                                      // (Example in docs also shows value 2 without explanation — treat as opaque number)
  enable_corp_external: boolean;
  corp_external_auth: number;         // Same enum as corp_internal_auth
  corp_internal_approve_only_by_admin?: boolean;
  corp_external_approve_only_by_admin?: boolean;
}

interface FileSecureSetting {
  enable_readonly_copy: boolean;      // Read-only copy allowed
  modify_only_by_admin: boolean;      // Only admin can modify
  enable_readonly_comment: boolean;   // Read-only commenting
  ban_share_external: boolean;        // Prohibit external sharing
}

interface FileWatermark {
  text: string;                       // Watermark text (empty string if not set)
  margin_type: 1 | 2;                 // 1=low density, 2=high density
  show_visitor_name: boolean;         // Pro-only: overlay visitor name
  force_by_admin: boolean;            // Corp admin forces watermark
  show_text: boolean;                 // Whether to display the text component
  force_by_space_admin: boolean;      // Space admin forces watermark
}
```

**Response selection rule** (observed behavior, not explicitly documented):
- When `fileid` identifies a FOLDER: response includes `member_list`
- When `fileid` identifies a FILE: response includes `file_member_list` (which contains inherited folder members plus any file-specific grants)

**Watermark fields**: All watermark fields (except `show_visitor_name`) only apply to WeDoc types. Pre-existing values are returned regardless of file type.

**Implementation Checklist:**
- Input: `fileid: z.string()`
- Response schema: `corp_internal_auth`/`corp_external_auth` typed as `number` (not enum) — WeCom examples show values outside documented 1/4/255
- Both `file_member_list` and `member_list` declared optional on response — exactly one populated based on whether fileid points to file vs folder
- Annotation: `readOnlyHint: true`

---

#### Not Exposed: `file_secure_setting`

WeCom provides a separate `file_secure_setting` endpoint for modifying a document's watermark (`text` / `margin_type` / `show_visitor_name` / `show_text`), but it is intentionally **NOT exposed as an MCP tool**. Rationale:
- Only applies to online documents (WeDoc types)
- Watermark is a niche visual-security config rarely needed in AI-driven workflows
- Current watermark state is still readable via `drive_get_file_permission` response

If watermark modification becomes necessary, a future `drive_file_secure_setting` tool can be added without other structural changes.

---

### §4.4 Documents Module

**Base URL**: `https://qyapi.weixin.qq.com/cgi-bin/wedoc`
**Status**: New

#### Resources (2)

Both resources are backed by **local caches** (`~/.wecom-mcp/<corp_id>/`) because WeCom exposes no list-API for either entity type. See §2.9 for the shared factory + §1 for the "Near-zero state" policy.

| Name | URI Template | Backing file | Contents |
|------|-------------|--------------|----------|
| `doc-documents-list` | `wecom-doc://documents` | `doc-documents.json` | Known documents: `{docid, doc_name, doc_type, created_at?, last_fetched_at?, snapshot?}` |
| `doc-forms-list` | `wecom-doc://forms` | `doc-forms.json` | Known forms: `{formid, form_title, created_at?, last_fetched_at?, snapshot?}` |

Detail resources (`wecom-doc://documents/{docid}` / `wecom-doc://forms/{formid}`) are NOT added — existing tools (`doc_get_info`, `doc_get_form_info`) serve that purpose and auto-refresh the cache. Keeping only the list resources avoids surface bloat while solving the discoverability gap.

**Important constraints**:
- **Doc API and Drive API are separate creation paths and are NOT interchangeable.** `doc_create` returns a `docid` for use with Doc APIs; `drive_create_file` returns only a `fileid` for use with Drive APIs. **A doc created via `drive_create_file` CANNOT be edited through the Doc API** (no `docid` is ever issued for it). To manage a document through this module, always create it via `doc_create`.
- `docid` is returned **ONLY at creation time** (`doc_create` response). It is not derivable from a `fileid` or retrievable later via any list/query API. Callers must persist it when they create the doc.
- "API-created" in the "only API-created documents are manageable" rule specifically means created via `doc_create` — not via `drive_create_file` and not via the WeCom UI.
- `doc_type` values: 3 = 文档 (document), 4 = 表格 (spreadsheet), 10 = 智能表格 (smartsheet). 收集表 (form) is NOT created here — see Form Tools section.
- Documents physically live inside Drive spaces. When `spaceid` + `fatherid` are provided, the doc is placed in that folder. Both are optional (WeCom places the doc at a default location if omitted), but they must be provided together when specified.

#### Doc Management Tools (6)

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `doc_create` | `create_doc` | Create a new document (doc/spreadsheet/smartsheet). **Write-through**: caches `docid + doc_name + doc_type + created_at`. | — |
| `doc_rename` | `rename_doc` | Rename a document. **Write-through**: updates cached `doc_name`. | — |
| `doc_delete` | `del_doc` | Delete a document. **Auto-evicts** cached entry on success. | `destructiveHint` |
| `doc_get_info` | `get_doc_base_info` | Get document basic info (name, type, creator, times). **Write-through**: opportunistic cache upsert. | `readOnlyHint` |
| `doc_share` | `doc_share` | Get document share URL | `readOnlyHint` |
| `doc_evict_document_cache` | (local — no API call) | Remove a document entry from the LOCAL MCP cache. Use only when the cache is out of sync. | `destructiveHint` |

---

#### Tool: `doc_create`

Creates a new document, spreadsheet, or smartsheet. Returns the `docid` needed for all subsequent Doc API calls.

**Request/Response:**

```typescript
interface DocCreateRequest {
  spaceid?: string;                   // Target Drive space; if set, fatherid must also be set
  fatherid?: string;                  // Parent folder fileid (use spaceid for root). Paired with spaceid.
  doc_type: DocType;                  // Required
  doc_name: string;                   // Required. ≤ 255 chars (truncated beyond that, not rejected).
  admin_users?: string[];             // Document admins by userid
}

type DocType =
  | 3      // 文档 document
  | 4      // 表格 spreadsheet
  | 10;    // 智能表格 smartsheet

interface DocCreateResponse extends WeComBaseResponse {
  url: string;                        // Access URL for viewing the doc
  docid: string;                      // PRIMARY KEY for all other Doc API calls — persist immediately.
                                      // This is the ONLY endpoint that returns docid.
}
```

**Location rules:**
- If `spaceid`/`fatherid` are both omitted, WeCom places the doc at a default location (per the calling app's configuration).
- If only one of `spaceid`/`fatherid` is provided, the request is invalid.
- The parent specified by `fatherid` must exist in `spaceid` and be writable by the app.

**Identity model reminder:** The returned `docid` is distinct from the Drive `fileid` of the same document. Drive-side operations (`drive_list_files`, `drive_move_file`, `drive_get_file_permission`) continue to use `fileid`; Doc-side operations use `docid`. There is currently no public API to translate between the two — persist both if you need both views.

**Implementation Checklist:**
- Input: `spaceid`/`fatherid` both-or-neither (zod refinement: if one is set, the other must be too)
- `doc_type: z.enum([3, 4, 10])` — NOT for forms (use `doc_create_form` instead)
- `doc_name` length not strictly validated (server truncates beyond 255)
- Handler: persist `docid` from response immediately (tool surfaces it to LLM for downstream use)
- Annotation: none (write)

---

#### Tool: `doc_rename`

Renames a document, spreadsheet, smartsheet, OR collection form. Single endpoint handles both kinds of entities via mutually exclusive ID parameters.

**Request/Response:**

```typescript
interface DocRenameRequest {
  docid?: string;                     // For 文档/表格/智能表格 (doc_type 3/4/10). XOR with formid.
  formid?: string;                    // For 收集表 (collection form). XOR with docid. First appearance of formid.
  new_name: string;                   // Required. ≤ 255 chars (truncated beyond that, not rejected).
}

// Response is plain WeComBaseResponse
```

**Constraints:**
- Exactly ONE of `docid` or `formid` must be provided (XOR)
- **Can only rename entities created by the calling app** (self-built app's own creations). Other apps' docs/forms return an auth error.

**ID taxonomy reminder**: WeCom uses three distinct identifiers for WeDoc-family objects:
- `fileid` — Drive-level (wedrive APIs)
- `docid` — Doc-level for 文档/表格/智能表格 (wedoc APIs)
- `formid` — Form-level for 收集表 (wedoc collection-form APIs)

They are NOT interchangeable; each API accepts the one it documents.

**Implementation Checklist:**
- Input validation: `xorRefinement(['docid', 'formid'])` (§2.8.3) — exactly one required
- Ownership-check: only app-own entities are renamable; WeCom returns permission error otherwise
- Annotation: none (write)

---

#### Tool: `doc_delete`

Deletes a document, spreadsheet, smartsheet, OR collection form. Same XOR-ID pattern as `doc_rename`.

**Request/Response:**

```typescript
interface DocDeleteRequest {
  docid?: string;                     // XOR with formid
  formid?: string;                    // XOR with docid
}

// Response is plain WeComBaseResponse
```

**Constraints:**
- Exactly ONE of `docid` or `formid` must be provided (XOR)
- **Can only delete entities created by the calling app**
- Irreversible — tool must carry `destructiveHint: true`

**Implementation Checklist:**
- Input: `xorRefinement(['docid', 'formid'])`
- Annotation: `destructiveHint: true`

---

#### Tool: `doc_get_info`

Returns basic metadata for a document, spreadsheet, or smartsheet. Despite the WeCom doc mentioning "及收集表" (and collection forms) in its description, **this endpoint only accepts `docid` — it does NOT accept `formid`**. For collection-form metadata, use `doc_get_form_info`.

**Request/Response:**

```typescript
interface DocGetInfoRequest {
  docid: string;                      // Required. formid NOT accepted here.
}

interface DocGetInfoResponse extends WeComBaseResponse {
  doc_base_info: DocBaseInfo;
}

interface DocBaseInfo {
  docid: string;
  doc_name: string;
  create_time: number;                // uint64 Unix timestamp
  modify_time: number;                // uint64 Unix timestamp
  doc_type: DocType;                  // 3 | 4 | 10
}
```

**Note**: Unlike my earlier sketch, the real response does NOT include `creator_userid`. Authorship is not exposed at this endpoint.

**Implementation Checklist:**
- Input: `docid` ONLY (NO formid support here — use `exclusiveFieldsRefinement(['formid'])`)
- Annotation: `readOnlyHint: true`

---

#### Tool: `doc_share`

Returns a share URL for a document, spreadsheet, smartsheet, OR collection form. Same `docid` XOR `formid` pattern as `doc_rename` / `doc_delete`.

**Request/Response:**

```typescript
interface DocShareRequest {
  docid?: string;                     // For 文档/表格/智能表格. XOR with formid.
  formid?: string;                    // For 收集表. XOR with docid.
}

interface DocShareResponse extends WeComBaseResponse {
  share_url: string;                  // Shareable URL. Note: singular field (matches drive_share_file;
                                      // contrast drive_share_space which returns space_share_url).
}
```

**Constraints:**
- Exactly ONE of `docid` / `formid` must be provided (XOR)
- Only accessible for entities created by the calling app

**Share-URL field name comparison** across the codebase:

| Tool | Field name |
|------|------------|
| `drive_share_space` | `space_share_url` |
| `drive_share_file` | `share_url` |
| `doc_share` | `share_url` |

**Implementation Checklist:**
- Input: `xorRefinement(['docid', 'formid'])` (accepts both forms unlike `doc_get_info`)
- Annotation: `readOnlyHint: true`

#### Content Editing Tools (5)

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `doc_get_content` | `document/get` | Fetch document tree + current version (required preflight for doc_edit_content) | `readOnlyHint` |
| `doc_edit_content` | `document/batch_update` | Batch-edit rich-text document content (doc_type=3) | — |
| `doc_get_sheet_properties` | `spreadsheet/get_sheet_properties` | List sheet tabs in a spreadsheet (sheet_id, title, dimensions) | `readOnlyHint` |
| `doc_get_sheet_range_data` | `spreadsheet/get_sheet_range_data` | Read cell values/formats from a spreadsheet range (A1 notation) | `readOnlyHint` |
| `doc_edit_sheet` | `spreadsheet/batch_update` | Batch-edit spreadsheet structure and cells (doc_type=4) | — |

---

#### Tool: `doc_get_content`

Returns the full content tree of a document plus its current `version` number. This is the **required preflight** for `doc_edit_content`: edit operations need accurate node indices and a version that is ≤ 100 away from the latest.

**Request/Response:**

```typescript
interface DocGetContentRequest {
  docid: string;
}

interface DocGetContentResponse extends WeComBaseResponse {
  version: number;                    // Pass this to doc_edit_content.version (drift ≤ 100)
  document: DocNode;                  // Root of the document tree
}
```

**Node tree:**

```typescript
interface DocNode {
  begin: number;                      // Start index (0-based)
  end: number;                        // End index
  type: DocNodeType;
  property?: DocNodeProperty;         // Type-specific formatting properties
  children?: DocNode[];
  text?: string;                      // Present only when type === "Text"
}

type DocNodeType =
  | "Document"                        // Root
  | "MainStory"                       // Main body container
  | "Section"                         // Section
  | "Paragraph"                       // Paragraph
  | "Table"                           // Table
  | "TableRow"                        // Table row
  | "TableCell"                       // Table cell
  | "Text"                            // Text run (has text + run_property)
  | "Drawing";                        // Drawing object (image, chart, etc.)

// Property shape is a oneof — which sub-property is populated depends on node type
interface DocNodeProperty {
  section_property?: SectionProperty;       // for Section
  paragraph_property?: ParagraphProperty;   // for Paragraph
  run_property?: RunProperty;               // for Text
  table_property?: TableProperty;           // for Table
  table_row_property?: TableRowProperty;    // for TableRow
  table_cell_property?: TableCellProperty;  // for TableCell
  drawing_property?: DrawingProperty;       // for Drawing
}
```

**Per-type properties** (grouped; all fields optional unless noted):

> Enum values below (`PageOrientation`, `LineSpacingRule`, `AlignmentType`, `TextDirection`, `TextVerticalAlign`, `TableHorizontalAlignmentType`, `TableLayoutType`, `VerticalAlignment`, `AddonSourceType`, `RelativeFromHorizontal`, `RelativeFromVertical`, `WrapText`) are **opaque to the MCP layer** — `doc_get_content` is a read-side passthrough; we do not construct or switch on these values. Parse with lenient unions (see §3.7); full enum value lists live in WeCom's official docs.

```typescript
// ── Section ─────────────────────────────────────────────────────────────
interface SectionProperty {
  page_size?: PageSize;
  page_margins?: PageMargins;
}

interface PageSize {
  width: number;                      // double, pixels
  height: number;                     // double, pixels
  orientation?: PageOrientation;      // opaque; WeCom enum, passthrough
}

type PageOrientation = string;        // Values: PAGE_ORIENTATION_{UNSPECIFIED|PORTRAIT|LANDSCAPE}

interface PageMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

// ── Paragraph ────────────────────────────────────────────────────────────
interface ParagraphProperty {
  number_property?: NumberProperty;
  spacing?: Spacing;
  indent?: Indent;
  alignment_type?: AlignmentType;
  text_direction?: TextDirection;
}

interface NumberProperty {
  nesting_level: number;              // Indent level
  number_id: string;                  // All paragraphs in the same list share this ID
}

interface Spacing {
  before?: number;                    // Pixels (doc labels as 段后; actual mapping may vary)
  after?: number;                     // Pixels
  line?: number;                      // Pixels
  line_rule?: LineSpacingRule;
}

type LineSpacingRule = string;        // Values: LINE_SPACING_RULE_{UNSPECIFIED|AUTO|EXACT|AT_LEAST}

interface Indent {
  left?: number;                      // Pixels
  left_chars?: number;                // 1/20 character width units
  right?: number;
  right_chars?: number;
  hanging?: number;
  hanging_chars?: number;
  first_line?: number;
  first_line_chars?: number;
}

type AlignmentType = string;          // Values: ALIGNMENT_TYPE_{UNSPECIFIED|CENTER|BOTH|DISTRIBUTE|LEFT|RIGHT}
type TextDirection = string;          // Values: TEXT_DIRECTION_{UNSPECIFIED|RIGHT_TO_LEFT|LEFT_TO_RIGHT}

// ── Text run ─────────────────────────────────────────────────────────────
interface RunProperty {
  font?: string;
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;                     // Hex RRGGBB
  spacing?: number;                   // Character spacing
  size?: number;                      // Half-points (1/144 inch)
  shading?: Shading;
  vertical_align?: TextVerticalAlign;
  is_placeholder?: boolean;
}

interface Shading {
  foreground_color?: string;          // Hex RRGGBB
  background_color?: string;          // Hex RRGGBB
}

type TextVerticalAlign = string;      // Values: RUN_VERTICAL_ALIGN_{UNSPECIFIED|BASELINE|SUPER_SCRIPT|SUB_SCRIPT}

// ── Table ────────────────────────────────────────────────────────────────
interface TableProperty {
  table_width?: TableWidth;
  horizontal_alignment_type?: TableHorizontalAlignmentType;
  table_layout?: TableLayoutType;
}

interface TableWidth {
  width: number;                      // Pixels
  type?: TableLayoutType;             // Shares enum values with TableLayoutType per the docs
}

type TableHorizontalAlignmentType = string;  // TABLE_HORIZONTAL_ALIGNMENT_TYPE_{UNSPECIFIED|CENTER|LEFT|START}
type TableLayoutType = string;               // TABLE_LAYOUT_TYPE_{UNSPECIFIED|FIXED|AUTO_FIT}

interface TableRowProperty {
  is_header?: boolean;
}

interface TableCellProperty {
  table_cell_borders?: Borders;
  vertical_alignment?: VerticalAlignment;
}

interface Borders {
  top?: BorderProperty;
  left?: BorderProperty;
  bottom?: BorderProperty;
  right?: BorderProperty;
}

interface BorderProperty {
  color?: string;                     // Hex RRGGBB
  width?: number;                     // Pixels
}

type VerticalAlignment = string;      // VERTICAL_ALIGNMENT_{UNSPECIFIED|TOP|CENTER|BOTH|BOTTOM}

// ── Drawing ──────────────────────────────────────────────────────────────
// Nested geometry substructures (RelativeRect, Transform2D, PositiveSize2D, AnchorPicture,
// PositionHorizontal/Vertical, WrapSquare) are read-side passthrough only. Interfaces
// kept as rough sketches; field-level validation skipped. See WeCom docs for full shape.
interface DrawingProperty {
  inline_keyword?: Inline;            // Inline drawing (flows with text)
  anchor?: Anchor;                    // Floating drawing
  is_placeholder?: boolean;
}

interface Inline {
  picture?: { uri?: string; relative_rect?: RelativeRect; shape?: ShapeProperties };
  addon?: { addon_id: string; addon_source?: AddonSourceType };
}

interface Anchor {
  picture?: AnchorPicture;
}

interface AnchorPicture {
  uri?: string;
  relative_rect?: RelativeRect;
  shape?: ShapeProperties;
  position_horizontal?: { pos_offset?: number; relative_from?: RelativeFromHorizontal };
  position_vertical?: { pos_offset?: number; relative_from?: RelativeFromVertical };
  wrap_none?: boolean;
  wrap_square?: { wrap_text?: WrapText };
  wrap_top_and_bottom?: boolean;
  behind_doc?: boolean;
  allow_overlap?: boolean;
}

// Fractional crop offsets in 0.1% units (75000 = 75%)
interface RelativeRect { left?: number; top?: number; right?: number; bottom?: number }
interface ShapeProperties { transform?: Transform2D }
interface Transform2D { extent?: { cx: number; cy: number }; rotation?: number }  // 1/60000 degrees, cw+

type AddonSourceType = string;           // ADDON_SOURCE_TYPE_{UNSPECIFIED|NONE|LATEX|SIGN|SIGN_BAR}
type RelativeFromHorizontal = string;    // RELATIVE_FROM_HORIZONTAL_* (9 values per WeCom docs)
type RelativeFromVertical = string;      // RELATIVE_FROM_VERTICAL_* (9 values per WeCom docs)
type WrapText = string;                  // WRAP_TEXT_{BOTH_UNSPECIFIED|BOTH_SIDES|LEFT|RIGHT|LARGEST}
```

**Handler strategy**: The MCP tool returns the raw response as JSON. The LLM walks the `document` tree to find target `Text` nodes by their `text` field + `begin`/`end` indices, then constructs `doc_edit_content.requests` referring to those indices. Because indices shift on every edit, call `doc_get_content` again after any edit to refresh them before the next batch.

**Implementation Checklist:**
- Input: `docid: z.string()`
- Response: large nested tree — use `DocNodeType` lenient enum (forward-compat allows unknown types)
- Handler: raw passthrough; avoid JSON-stringify size issues by surfacing the full tree — LLM prunes client-side
- Annotation: `readOnlyHint: true`

---

#### Tool: `doc_edit_content`

Batch-applies up to 30 editing operations to a rich-text document (`doc_type=3`). The endpoint is **`document/batch_update`** (NOT `mod_doc`). Operations are executed atomically — any single failure rolls back the entire batch.

**Preflight requirement**: before calling this tool, the caller MUST call `doc_get_content` to fetch the current document tree and `version`. Indices are ephemeral and drift with every edit.

**Request/Response:**

```typescript
interface DocEditContentRequest {
  docid: string;
  version?: number;                   // Expected document version. Difference from current must be ≤ 100.
                                      // Omit to skip version checking (server uses latest).
                                      // (Note: WeCom's example JSON misspells this field as "verison" —
                                      // the authoritative spelling per the parameter table is "version".)
  requests: UpdateRequest[];          // ≤ 30 per call. Each is a oneof operation.
}

// Response is plain WeComBaseResponse
```

**UpdateRequest — discriminated union (oneof)**: exactly ONE field must be populated per `UpdateRequest`. If multiple are set, only one is applied (undefined which).

```typescript
type UpdateRequest =
  | { replace_text: ReplaceText }
  | { insert_text: InsertText }
  | { delete_content: DeleteContent }
  | { insert_image: InsertImage }
  | { insert_page_break: InsertPageBreak }
  | { insert_table: InsertTable }
  | { insert_paragraph: InsertParagraph }
  | { update_text_property: UpdateTextProperty };
```

**Shared location types:**

```typescript
// A single-point position in the document
interface Location {
  index: number;                      // 0-based position
}

// A contiguous span starting at start_index
interface Range {
  start_index: number;                // 0-based
  length: number;                     // Span length
}
```

**Per-operation shapes:**

```typescript
// Replace text across up to 10 ranges simultaneously
interface ReplaceText {
  text: string;                       // Replacement text
  ranges: Range[];                    // ≤ 10 ranges
}

// Insert text at a single location
interface InsertText {
  text: string;
  location: Location;
}

// Delete a single contiguous range
interface DeleteContent {
  range: Range;
}

// Insert an image — image_id is obtained via the image-upload tool (doc_upload_image)
interface InsertImage {
  image_id: string;                   // URL/ID returned by image upload
  location: Location;
  width?: number;                     // Pixels
  height?: number;                    // Pixels
}

// Insert a page break at a location
interface InsertPageBreak {
  location: Location;
}

// Insert a table. Size limits: rows ≤ 100, cols ≤ 60, rows*cols ≤ 1000.
interface InsertTable {
  rows: number;
  cols: number;
  location: Location;
}

// Insert an empty paragraph
interface InsertParagraph {
  location: Location;
}

// Apply text formatting across up to 10 ranges
interface UpdateTextProperty {
  text_property: TextProperty;
  ranges: Range[];                    // ≤ 10 ranges
}

interface TextProperty {
  bold?: boolean;                     // Note: WeCom's parameter table misspells this as "blod";
                                      // the authoritative field name per the JSON example is "bold".
  color?: string;                     // Hex RRGGBB (no "#" prefix), e.g. "000000"
  background_color?: string;          // Hex RRGGBB
}
```

**Constraints:**
- `requests.length` ≤ 30
- `ReplaceText.ranges.length` ≤ 10
- `UpdateTextProperty.ranges.length` ≤ 10
- Table: `rows ≤ 100`, `cols ≤ 60`, `rows × cols ≤ 1000`
- `version` drift ≤ 100 from latest
- Colors: 6-char hex (no `#`)

**Atomicity**: if ANY operation in the batch fails, NO operations are applied. Partial success is impossible — safe to retry after fixing the failing operation.

**Handler strategy**: The MCP tool forwards the batch as-is. LLM is responsible for (1) fetching current document indices first, (2) ordering operations so cumulative index shifts are consistent, (3) keeping within the 30-operation cap.

**Index-shift algorithm — how operations interact within one batch:**

WeCom processes operations **sequentially in the order they appear in `requests[]`**. Each insertion or deletion shifts the indices of all content positioned AFTER it. Subsequent operations in the same batch must account for prior shifts.

Mental model: each operation's `index` / `range.start_index` / `range.length` refers to positions in the document AS IT EXISTS AFTER all preceding operations in this batch have been applied.

**Shift rules:**

| Operation | Effect on positions > the operation's index |
|-----------|---------------------------------------------|
| `insert_text` | positions ≥ index shift RIGHT by `text.length` |
| `insert_paragraph` / `insert_page_break` | positions ≥ index shift RIGHT by 1 |
| `insert_table(rows, cols)` | positions ≥ index shift RIGHT by table's serialized length (≥ rows × cols + structural tokens; exact value WeCom-internal) |
| `insert_image` | positions ≥ index shift RIGHT by 1 |
| `delete_content(range)` | positions ≥ range.start_index shift LEFT by range.length |
| `replace_text(range, text)` | positions ≥ range.start_index + range.length shift by (text.length − range.length) |
| `update_text_property` | no shift (pure attribute change) |

**Practical strategies for the LLM:**

1. **Prefer descending-index ordering** — if all operations target different regions, process them from highest index to lowest. This way no operation's target position is affected by earlier operations in the batch, so indices can be computed once from the initial `doc_get_content` response.
2. **For mixed insert/delete sequences in the same region** — compute indices operation-by-operation, applying the shift rules above manually.
3. **Safest path for complex edits** — split into multiple batches: issue batch → call `doc_get_content` again to get fresh indices → issue next batch. Trade-off: more API calls, but no index-math errors.
4. **`update_text_property` can be freely ordered** — it does not shift anything.

**Atomicity**: if ANY operation in the batch fails, NO operations apply. This is different from `doc_edit_sheet` (which applies sequentially and preserves prior successes). LLMs can treat `doc_edit_content` batches as all-or-nothing transactions.

**Version check**: the server rejects the batch if `version` differs from the latest by more than 100. Callers should re-fetch via `doc_get_content` if a batch fails with a version-drift error and retry.

**Implementation Checklist:**
- Input: `requests` array ≤ 30 (BATCH_LIMITS.docEditContent); `chunkBatch` NOT applicable (atomic semantics — splitting loses atomicity)
- Preflight REQUIRED: `doc_get_content` for indices + `version`
- Discriminator validation: each UpdateRequest must have exactly ONE operation field (enforce via zod `z.union`)
- Range / Location index validation: non-negative integers
- InsertTable limits: rows ≤ 100, cols ≤ 60, cells ≤ 1000
- Color format: hex RRGGBB regex `/^[0-9A-Fa-f]{6}$/`
- Version drift: retry via `doc_get_content` on version-mismatch error
- Annotation: none (write, atomic)

---

#### Tool: `doc_get_sheet_properties`

Returns the list of sheet tabs in a spreadsheet (`doc_type=4`) with each tab's `sheet_id`, title, and dimensions. Typical preflight call before `doc_edit_sheet` — LLMs use it to resolve sheet names to `sheet_id` values.

**Request/Response:**

```typescript
interface DocGetSheetPropertiesRequest {
  docid: string;
}

interface DocGetSheetPropertiesResponse extends WeComBaseResponse {
  properties: SheetProperties[];      // One entry per sheet tab in the spreadsheet
}

interface SheetProperties {
  sheet_id: string;                   // Unique tab identifier (used in all subsequent sheet ops)
  title: string;                      // Display name of the tab
  row_count: number;                  // Total rows
  column_count: number;               // Total columns
}
```

Resolves the `SheetProperties` TBD previously noted under `doc_edit_sheet` (`AddSheetResponse.properties` is this same type).

**Implementation Checklist:**
- Input: `docid: z.string()`
- Preflight for `doc_edit_sheet` — call this first to resolve sheet names → `sheet_id` values
- Annotation: `readOnlyHint: true`

---

#### Tool: `doc_get_sheet_range_data`

Reads cell values and formatting from a spreadsheet range specified in **A1 notation** (e.g. `"A1:B5"`). Resolves the `GridData` TBD referenced by `doc_edit_sheet.UpdateRangeRequest`.

**Request/Response:**

```typescript
interface DocGetSheetRangeDataRequest {
  docid: string;
  sheet_id: string;
  range: string;                      // A1 notation, e.g. "A1", "A1:B5", "C3:C10"
}

interface DocGetSheetRangeDataResponse extends WeComBaseResponse {
  data: {
    result: GridData;                 // Cell data for the requested range
  };
}
```

**`GridData` — the canonical cell-data structure** (shared with `UpdateRangeRequest.grid_data` on the write path):

```typescript
interface GridData {
  start_row: number;                  // 0-based row of the top-left cell
  start_column: number;               // 0-based column of the top-left cell
  rows: RowData[];                    // Row-major cells
}

interface RowData {
  values: CellData[];                 // One entry per column in this row
}

interface CellData {
  cell_value?: CellValue;
  cell_format?: CellFormat;
}

// oneof — currently only text OR link (WeCom docs: "暂时只支持文本、链接")
type CellValue =
  | { text: string }
  | { link: Link };

interface Link {
  url: string;
  text: string;                       // Display label for the hyperlink
}

interface CellFormat {
  text_format?: TextFormat;
}

interface TextFormat {
  font?: string;                      // Font name — must be one of WeCom's ~160 supported fonts (see note below)
  font_size?: number;                 // 1..72
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  underline?: boolean;
  color?: Color;
}

// RGBA color; each channel 0..255. alpha defaults to 255 (opaque).
interface Color {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}
```

**A1 notation rules:**
- Format: `<top-left>:<bottom-right>` where each cell ref is `<COL><ROW>` (e.g. `A1`, `C10`)
- Single-cell ranges are valid (`A1:A1`)
- Bottom-right must be at or beyond top-left; e.g. `B5:A1` is invalid
- Row and column are 1-based in A1 notation (but `start_row`/`start_column` in the `GridData` response are 0-based — note the mismatch)

**Range limits** (match `UpdateRangeRequest`):
- Rows ≤ 1000
- Columns ≤ 200
- Total cells ≤ 10 000

**Font constraint**: `TextFormat.font` must be from WeCom's supported-font whitelist (~160 entries, including `Microsoft YaHei`, `SimSun`, `SimHei`, `Arial`, `Times New Roman`, `Calibri`, `Courier New`, `Consolas`, etc.). The spec keeps this as `string` — enforcing the full enum as a TypeScript literal union would bloat the spec without meaningful safety (WeCom validates server-side). Implementations MAY ship a zod `z.enum(...)` schema for stricter validation.

**CellValue evolution**: WeCom docs state "暂时只支持" for `text`/`link`, implying more variants (number, date, formula?) may be added. The discriminated union is currently closed (2 shapes), but consumers should expect additive changes.

**Implementation Checklist:**
- Input: `range: z.string()` (A1 notation; client-side regex validation: `/^[A-Z]+\d+(:[A-Z]+\d+)?$/`)
- Range limits enforced server-side: rows ≤ 1000, cols ≤ 200, cells ≤ 10 000
- `TextFormat.font` validation: `z.string()` (font whitelist has ~160 entries — omitted from spec; WeCom validates)
- Response `CellValue` currently `text | link` — lenient union with passthrough for forward compat (§3.7)
- Annotation: `readOnlyHint: true`

---

#### Tool: `doc_edit_sheet`

Batch-applies up to 5 editing operations to a spreadsheet (`doc_type=4`). Endpoint is **`spreadsheet/batch_update`** (NOT `mod_sheet`).

**Atomicity differs from `doc_edit_content`**: operations execute sequentially; on the first failure, execution STOPS but **already-applied operations are NOT rolled back**. Inspect the response's `responses` array (same length as request's `requests` up to the failure point) to determine what succeeded.

**Request/Response:**

```typescript
interface DocEditSheetRequest {
  docid: string;
  requests: SheetUpdateRequest[];     // ≤ 5 per call
}

interface DocEditSheetResponse extends WeComBaseResponse {
  data: {
    responses: SheetUpdateResponse[]; // Parallel array to request's requests (same order, may be shorter on partial failure)
  };
}
```

**`SheetUpdateRequest` — oneof**: exactly ONE field per element. 4 operation types.

```typescript
type SheetUpdateRequest =
  | { add_sheet_request: AddSheetRequest }
  | { delete_sheet_request: DeleteSheetRequest }
  | { update_range_request: UpdateRangeRequest }
  | { delete_dimension_request: DeleteDimensionRequest };

type SheetUpdateResponse =
  | { add_sheet_response: AddSheetResponse }
  | { delete_sheet_response: DeleteSheetResponse }
  | { update_range_response: UpdateRangeResponse }
  | { delete_dimension_response: DeleteDimensionResponse };
```

**Per-operation shapes:**

```typescript
// ── Add sheet ────────────────────────────────────────────────────────────
// Size limits: column_count ≤ 200, row_count × column_count ≤ 10_000
interface AddSheetRequest {
  title: string;                      // Sheet tab name
  row_count: number;                  // Initial rows
  column_count: number;               // Initial columns
}

interface AddSheetResponse {
  properties: SheetProperties;        // Full properties of the newly created sheet (see doc_get_sheet_properties section)
}

// ── Delete sheet ─────────────────────────────────────────────────────────
interface DeleteSheetRequest {
  sheet_id: string;
}

interface DeleteSheetResponse {
  sheet_id: string;                   // Echoes the deleted sheet's ID
}

// ── Update cell range ────────────────────────────────────────────────────
// Size limits: rows ≤ 1000, columns ≤ 200, total cells ≤ 10_000
interface UpdateRangeRequest {
  sheet_id: string;
  grid_data: GridData;                // Cell payload — shape defined in a companion WeCom doc (TBD).
                                      // Typically contains row-major cell values plus metadata.
}

interface UpdateRangeResponse {
  updated_cells: number;              // Count of cells successfully written
}

// ── Delete rows or columns ───────────────────────────────────────────────
// Range semantics: half-open [start_index, end_index). end_index MUST be > start_index.
// Indices are 1-based per the WeCom docs.
interface DeleteDimensionRequest {
  sheet_id: string;
  dimension: SheetDimension;
  start_index: number;                // 1-based, inclusive
  end_index: number;                  // 1-based, exclusive; must be > start_index
}

type SheetDimension =
  | "ROW"
  | "COLUMN";

interface DeleteDimensionResponse {
  deleted: number;                    // Number of rows or columns removed
}

// SheetProperties — full definition in the doc_get_sheet_properties section
// (sheet_id, title, row_count, column_count)

// GridData — full definition in the doc_get_sheet_range_data section
// (start_row, start_column, rows[] → values[] → {cell_value, cell_format})
```

**Constraints summary:**
- `requests.length` ≤ 5 (far tighter than `doc_edit_content`'s 30)
- `AddSheet`: `column_count ≤ 200`, `row_count × column_count ≤ 10_000`
- `UpdateRange`: range ≤ 1000 rows, ≤ 200 columns, ≤ 10_000 cells
- `DeleteDimension`: 1-based indices, half-open `[start_index, end_index)`, `end_index > start_index`

**Partial-success handling**: because of the non-atomic semantics, the handler must surface the full `data.responses` array to the LLM so it can observe which operations landed. On error, WeCom still returns the partial success list — do not collapse to a simple pass/fail.

**Failure-recovery algorithm:**

When `errcode !== 0` is returned with a partial `data.responses`:

1. `responses.length` = N means operations `requests[0..N-1]` **succeeded and are permanently applied**. They are NOT rolled back server-side; re-applying them would double-apply (e.g., adding the same sheet twice, deleting the same dimension twice).
2. The operation at `requests[N]` failed — the error details (WeCom `errmsg`) describe why.
3. Operations `requests[N+1..]` were **not executed**.

**Client recovery paths:**

| Scenario | Recommended action |
|----------|-------------------|
| Failure is due to a bad parameter in op N | Fix op N's parameters, resubmit batch containing ONLY `requests[N..]` (the previously-succeeded ops are already applied) |
| Failure is transient (network / 620004) | Resubmit batch containing `requests[N..]`; server state is consistent with op N-1 |
| Failure is due to resource conflict (e.g., deleting a sheet that op N-1 already deleted) | Inspect server state via `doc_get_sheet_properties`, then construct a new batch from scratch |
| Operations are commutative and order-independent (e.g., 5 `add_sheet` calls) | The N failed ones can be retried individually or as a new batch |

**Critical rule for idempotency**: `add_sheet` / `add_view` / `add_fields` / `add_records` are NOT idempotent — re-submitting creates duplicates. Failure recovery must skip already-succeeded operations (use the `responses.length` marker).

**Handler responsibility**: the MCP tool MUST include `responses` in the response shown to the LLM even when `errcode !== 0`. Do NOT mask partial success by only surfacing the error. Example response format:

```json
{
  "error": true,
  "errcode": 40069,
  "errmsg": "...",
  "partial_success": {
    "succeeded_count": 2,
    "failed_index": 2,
    "responses": [/* first 2 responses */]
  }
}
```

This lets the LLM decide whether to retry, re-plan, or abandon.

**Implementation Checklist:**
- Input: `requests` array ≤ 5 (BATCH_LIMITS.docEditSheet); NO chunking (sequential-stop-on-fail semantics would mask partial success across chunks)
- Discriminator validation: each SheetUpdateRequest has exactly ONE `*_request` field (zod union)
- Partial-failure handling: response `responses.length < requests.length` → surface both succeeded ops and error to LLM
- Constraint per operation:
  - AddSheet: `column_count ≤ 200`, `row_count × column_count ≤ 10_000`
  - UpdateRange range: rows ≤ 1000, cols ≤ 200, cells ≤ 10_000
  - DeleteDimension: 1-based half-open `[start_index, end_index)`, `end_index > start_index`, `dimension: z.enum(['ROW','COLUMN'])`
- Annotation: none (write, non-atomic)

---

#### Smart Sheet Tools (25)

**Sheet operations (4):**

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `doc_smartsheet_add_sheet` | `smartsheet/add_sheet` | Add a new sheet tab | — |
| `doc_smartsheet_delete_sheet` | `smartsheet/delete_sheet` | Delete a sheet tab | `destructiveHint` |
| `doc_smartsheet_update_sheet` | `smartsheet/update_sheet` | Update sheet properties (name, etc.) | — |
| `doc_smartsheet_get_sheet` | `smartsheet/get_sheet` | List sheets in a smartsheet doc (optional filter by sheet_id; include dashboards/external pages) | `readOnlyHint` |

**View operations (4):**

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `doc_smartsheet_add_view` | `smartsheet/add_view` | Create a new view (grid, kanban, etc.) | — |
| `doc_smartsheet_delete_views` | `smartsheet/delete_views` | Delete one or more views (batch) | `destructiveHint` |
| `doc_smartsheet_update_view` | `smartsheet/update_view` | Update view configuration | — |
| `doc_smartsheet_get_views` | `smartsheet/get_views` | List all views in a sheet | `readOnlyHint` |

**Field operations (4):**

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `doc_smartsheet_add_fields` | `smartsheet/add_fields` | Add field (column) definitions | — |
| `doc_smartsheet_delete_fields` | `smartsheet/delete_fields` | Delete fields | `destructiveHint` |
| `doc_smartsheet_update_fields` | `smartsheet/update_fields` | Update field properties | — |
| `doc_smartsheet_get_fields` | `smartsheet/get_fields` | Get field definitions for a sheet | `readOnlyHint` |

**Record operations (4):**

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `doc_smartsheet_add_records` | `smartsheet/add_records` | Add records (rows) to a sheet | — |
| `doc_smartsheet_delete_records` | `smartsheet/delete_records` | Delete records from a sheet | `destructiveHint` |
| `doc_smartsheet_update_records` | `smartsheet/update_records` | Update record values | — |
| `doc_smartsheet_get_records` | `smartsheet/get_records` | Query records with optional filters | `readOnlyHint` |

**Field Group operations (4):**

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `doc_smartsheet_add_field_group` | `smartsheet/add_field_group` | Create a field group with optional member fields | — |
| `doc_smartsheet_delete_field_groups` | `smartsheet/delete_field_groups` | Delete one or more field groups (batch) | `destructiveHint` |
| `doc_smartsheet_update_field_group` | `smartsheet/update_field_group` | Update field group name or members | — |
| `doc_smartsheet_get_field_groups` | `smartsheet/get_field_groups` | List field groups in a sheet (paginated) | `readOnlyHint` |

**Content Permission operations (5):**

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `doc_smartsheet_get_content_priv` | `smartsheet/content_priv/get_sheet_priv` | Query all-member rule or extra-permission rules | `readOnlyHint` |
| `doc_smartsheet_update_content_priv` | `smartsheet/content_priv/update_sheet_priv` | Update per-sheet privilege configuration in a rule | — |
| `doc_smartsheet_create_content_priv_rule` | `smartsheet/content_priv/create_rule` | Create a new extra-permission rule | — |
| `doc_smartsheet_update_content_priv_rule_members` | `smartsheet/content_priv/mod_rule_member` | Add/remove members in an extra rule | — |
| `doc_smartsheet_delete_content_priv_rule` | `smartsheet/content_priv/delete_rule` | Delete one or more extra-permission rules | `destructiveHint` |

##### Shared Record / CellValue Types

```typescript
// Record key-type — selects whether the values map uses field titles or field IDs as keys
type CellValueKeyType =
  | "CELL_VALUE_KEY_TYPE_FIELD_TITLE"
  | "CELL_VALUE_KEY_TYPE_FIELD_ID";

// Add-side record (no record_id — server assigns)
interface AddRecord {
  values: Record<string, CellValue>;  // key = field_title or field_id (per CellValueKeyType)
}

// Read-side / update-side record (has record_id)
interface CommonRecord {
  record_id: string;
  values: Record<string, CellValue>;
}

// Full read-only record shape returned by get_records — richer than CommonRecord
interface FullRecord extends CommonRecord {
  create_time: string;                // Unix ms timestamp as string
  update_time: string;                // Unix ms timestamp as string
  creator_name: string;
  updater_name: string;
}

// Sort spec for record queries. DISTINCT from ViewProperty's SortSpec
// (which uses sort_infos[] with field_id). This one uses field_title
// directly at the top level of each array element.
interface RecordSort {
  field_title: string;                // The sort field's title (NOT field_id)
  desc?: boolean;                     // Default false (ascending)
}

// CellValue shape depends on the field's type. No JSON discriminator — caller
// must know the field type and provide the matching shape. Writers get 4 field
// types that REJECT values: CREATED_TIME, MODIFIED_TIME, CREATED_USER, MODIFIED_USER.
// Read responses (get_records) include two additional variants: REFERENCE and AUTONUMBER.
type CellValue =
  | CellTextValue[]              // FIELD_TYPE_TEXT
  | number                       // FIELD_TYPE_NUMBER | PROGRESS | CURRENCY | PERCENTAGE
  | boolean                      // FIELD_TYPE_CHECKBOX
  | string                       // FIELD_TYPE_DATE_TIME (Unix ms as string) | PHONE_NUMBER | EMAIL | BARCODE
  | CellImageValue[]             // FIELD_TYPE_IMAGE
  | CellAttachmentValue[]        // FIELD_TYPE_ATTACHMENT
  | CellUserValue[]              // FIELD_TYPE_USER
  | CellUrlValue[]               // FIELD_TYPE_URL (array reserved; practically 1 element)
  | CellOption[]                 // FIELD_TYPE_SELECT | SINGLE_SELECT
  | CellLocationValue[]          // FIELD_TYPE_LOCATION (length ≤ 1)
  | string[]                     // FIELD_TYPE_REFERENCE (read-only: record IDs of linked rows)
  | CellAutoNumberValue[];       // FIELD_TYPE_AUTONUMBER (read-only)

// Cell sub-types

interface CellTextValue {
  type: "text" | "url";          // type="url" overlaps semantically with CellUrlValue (legacy)
  text: string;
  link?: string;                 // Required when type="url"
}

interface CellImageValue {
  id: string;                    // Client-supplied custom ID
  title: string;
  image_url: string;             // Obtain via upload-image endpoint
  width: number;                 // int32
  height: number;                // int32
}

interface CellAttachmentValue {
  name: string;
  size: number;                  // int32
  file_ext: string;              // Extension. Folder = empty; Form = "FORM"; Doc = "DOC";
                                 // Sheet = "SHEET"; Slide = "SLIDE"; Mind = "MIND";
                                 // Flowchart = "FLOWCHART"; Smartsheet = "SMARTSHEET"
  file_id: string;
  file_url: string;              // For Drive files: obtained via file share endpoint. For docs: doc URL.
  file_type: CellAttachmentFileType;
  doc_type: "1" | "2";           // "1" = folder, "2" = file (string, not number)
}

type CellAttachmentFileType =
  | "Folder"                     // 文件夹
  | "Wedrive"                    // 微盘文件
  | "30"                         // 收集表 (form)
  | "50"                         // 文档 (doc)
  | "51"                         // 表格 (spreadsheet)
  | "52"                         // 幻灯片 (slides)
  | "54"                         // 思维导图 (mind map)
  | "55"                         // 流程图 (flowchart)
  | "70";                        // 智能表 (smartsheet)

interface CellUserValue {
  user_id?: string;              // NOTE: `user_id` (underscore), NOT `userid` — diverges from Contact API's userid.
                                 // Optional on read because the populated identity depends on `id_type` (see below).
  tmp_external_userid?: string;  // READ-ONLY: temporary external-user ID, unique per smartsheet.
                                 // Convert to real external_userid via WeCom's tmp_external_userid conversion API.
  agentid?: number;              // READ-ONLY: WeCom app ID when id_type = 3
  id_type?: CellUserIdType;      // READ-ONLY: selects which of the above fields is populated
}

// id_type semantics for CellUserValue on reads:
//   0 = unknown
//   1 = member (populates user_id)
//   2 = temporary external user (populates tmp_external_userid)
//   3 = application (populates agentid)
//   4 = app data sync (no other fields populated)
//   5 = AI-generated (no other fields populated)
//   6 = automation flow (no other fields populated)
type CellUserIdType = 0 | 1 | 2 | 3 | 4 | 5 | 6;

interface CellUrlValue {
  type: "url";                   // Literal "url"
  text: string;                  // Display label
  link: string;                  // Target URL
}

// Record-side option representation (distinct from the SelectOption used in field definitions).
// Used for selecting an existing option by id, OR auto-creating an option by omitting id.
interface CellOption {
  id?: string;                   // When present: selects existing option by ID
  style?: OptionStyle;           // 1..27; used when auto-creating a new option
  text?: string;                 // When id absent: tries to match existing text first; else creates new option
}

interface CellLocationValue {
  source_type: 1;                // Currently only 1 (Tencent Maps)
  id: string;                    // Location ID
  latitude: string;              // String-encoded
  longitude: string;
  title: string;                 // Location display name
}

// Read-only cell value for AUTONUMBER fields
interface CellAutoNumberValue {
  seq: string;                   // Sequence number
  text: string;                  // Display text (may include prefix/format applied to seq)
}
```

**Three "Option" shapes summary** — easy to confuse:

| Context | Type name | Required fields | Usage |
|---------|-----------|-----------------|-------|
| Field definition (add/update_fields) | `SelectOption` | `id`, `text` (style optional) | Defines selectable options on a field |
| Record cell value (add/update_records) | `CellOption` | All optional | Selects an option, or auto-creates by text |
| Filter condition (ViewProperty FilterCondition) | `string_value.value` (string[]) | — | Pass option IDs as filter criteria |

---

##### Shared SmartSheet Types

```typescript
// SmartSheet tab properties — distinct from spreadsheet SheetProperties (no row/column counts,
// has `index` instead since smartsheet uses records + fields rather than grid cells).
interface SmartSheetProperties {
  sheet_id: string;                   // 6-char random ID generated at creation
  title: string;
  index: number;                      // Tab position (int32)
}
```

---

##### Tool: `doc_smartsheet_add_sheet`

Adds a new sub-sheet to a smartsheet document (`doc_type=10`). The new sheet starts empty — no views, no fields, no records. Use the corresponding `add_view` / `add_fields` / `add_records` tools to populate it.

**Request/Response:**

```typescript
interface SmartsheetAddSheetRequest {
  docid: string;
  properties?: {                      // All optional; WeCom assigns defaults when omitted
    title?: string;
    index?: number;                   // Desired tab position
  };
}

interface SmartsheetAddSheetResponse extends WeComBaseResponse {
  properties: SmartSheetProperties;   // Populated with generated sheet_id + final title + index
}
```

**Note**: `sheet_id` is returned ONLY by this endpoint. Later queries/updates take `sheet_id` as input — persist it.

**Implementation Checklist:**
- Input: `docid` required; `properties` optional — all sub-fields optional
- Response: handler persists `sheet_id` for downstream use
- Annotation: none (write)

---

##### Tool: `doc_smartsheet_delete_sheet`

Deletes a sub-sheet from a smartsheet document. Irreversible — all views, fields, and records inside are removed.

**Request/Response:**

```typescript
interface SmartsheetDeleteSheetRequest {
  docid: string;
  sheet_id: string;
}

// Response is plain WeComBaseResponse
```

**Implementation Checklist:**
- Cascades: all views/fields/records inside removed
- Annotation: `destructiveHint: true`

---

##### Tool: `doc_smartsheet_update_sheet`

Updates a sub-sheet's properties. Currently the only modifiable field is `title` (the WeCom endpoint description explicitly limits this to "修改表格中某个子表的标题"); `index` and other fields are NOT updatable here despite `SmartSheetProperties` containing them.

**Request/Response:**

```typescript
interface SmartsheetUpdateSheetRequest {
  docid: string;
  properties: {
    sheet_id: string;                 // Required — identifies the sheet to update
    title?: string;                   // Optional new title. Only updatable field.
  };
}

// Response is plain WeComBaseResponse
```

**Implementation Checklist:**
- Input: only `title` is modifiable; ignore any `index` field if caller tries to include it
- Annotation: none (write)

---

##### Tool: `doc_smartsheet_get_sheet`

Lists sub-sheets of a smartsheet document. The endpoint name reads as singular ("get sheet") but the API actually returns an array. Filter by `sheet_id` to limit results; include `need_all_type_sheet: true` to include dashboards and external pages in addition to regular smartsheets.

**Request/Response:**

```typescript
interface SmartsheetGetSheetRequest {
  docid: string;
  sheet_id?: string;                  // Optional — filter to a single sheet
  need_all_type_sheet?: boolean;      // Default false. When true, includes dashboards + external pages.
}

interface SmartsheetGetSheetResponse extends WeComBaseResponse {
  sheet_list: SmartSheetListItem[];
}

// Distinct from SmartSheetProperties (no index; adds is_visible + type)
interface SmartSheetListItem {
  sheet_id: string;
  title: string;
  is_visible: boolean;
  type: SmartSheetType;
}

type SmartSheetType =
  | "smartsheet"                      // 智能表 (regular smart sheet)
  | "dashboard"                       // 仪表盘 (dashboard)
  | "external";                       // 说明页 (instruction/external page)
```

**Read-side vs write-side asymmetry:**

| Field | `SmartSheetProperties` (add response) | `SmartSheetListItem` (get response) |
|-------|---------------------------------------|--------------------------------------|
| `sheet_id` | ✓ | ✓ |
| `title` | ✓ | ✓ |
| `index` | ✓ | — (not returned in list) |
| `is_visible` | — | ✓ |
| `type` | — | ✓ |

**Default filter**: Without `need_all_type_sheet: true`, only `type: "smartsheet"` items are returned. This is the usual desired behavior — dashboards and external pages rarely need programmatic access.

**Implementation Checklist:**
- Input: `sheet_id` optional (filter); `need_all_type_sheet` defaults to false
- Response: `SmartSheetType` enum lenient for forward-compat
- Annotation: `readOnlyHint: true`

---

##### Shared View Types

```typescript
interface SmartSheetView {
  view_id: string;
  view_title: string;
  view_type: ViewType;
  property?: ViewProperty;            // Present on update_view / get_views responses; absent on add_view
}

// View layout types. WeCom docs also list "VEW_UNKNOWN" (sic — missing "I") as an invalid
// placeholder explicitly marked "传递该值不合法"; clients must never send it.
type ViewType =
  | "VIEW_TYPE_GRID"                  // 表格视图
  | "VIEW_TYPE_KANBAN"                // 看板视图
  | "VIEW_TYPE_GALLERY"               // 画册视图
  | "VIEW_TYPE_GANTT"                 // 甘特视图
  | "VIEW_TYPE_CALENDAR";             // 日历视图

// Required when view_type = VIEW_TYPE_GANTT
interface GanttViewProperty {
  start_date_field_id: string;        // Must reference a FIELD_TYPE_DATE_TIME field
  end_date_field_id: string;          // Must reference a FIELD_TYPE_DATE_TIME field
}

// Required when view_type = VIEW_TYPE_CALENDAR. Shape is identical to GanttViewProperty.
interface CalendarViewProperty {
  start_date_field_id: string;
  end_date_field_id: string;
}
```

---

##### Tool: `doc_smartsheet_add_view`

Adds a new view to a sub-sheet. Limit: 200 views per sheet.

**Request/Response:**

```typescript
interface SmartsheetAddViewRequest {
  docid: string;
  sheet_id: string;
  view_title: string;
  view_type: ViewType;
  property_gantt?: GanttViewProperty;       // Required when view_type = VIEW_TYPE_GANTT
  property_calendar?: CalendarViewProperty; // Required when view_type = VIEW_TYPE_CALENDAR
}

interface SmartsheetAddViewResponse extends WeComBaseResponse {
  view: SmartSheetView;
}
```

**Conditional-property rule:**
- `view_type = VIEW_TYPE_GANTT` → `property_gantt` required, `property_calendar` must be omitted
- `view_type = VIEW_TYPE_CALENDAR` → `property_calendar` required, `property_gantt` must be omitted
- Other view types → both properties must be omitted

**Field-type requirement**: `start_date_field_id` and `end_date_field_id` must both point to fields of type `FIELD_TYPE_DATE_TIME` (see the SmartSheet field types section).

**Implementation Checklist:**
- Input: `view_type: ViewTypeSchema` (5-value enum); conditional refinement — Gantt requires `property_gantt`, Calendar requires `property_calendar`, others forbid both
- Preflight (for Gantt/Calendar): `doc_smartsheet_get_fields` to find FIELD_TYPE_DATE_TIME fields
- Limit: 200 views per sheet (enforced server-side)
- Annotation: none (write)

---

##### Shared ViewProperty Types

```typescript
interface ViewProperty {
  auto_sort?: boolean;                // Auto-resort on record change
  sort_spec?: SortSpec;
  group_spec?: GroupSpec;
  filter_spec?: FilterSpec;
  is_field_stat_enabled?: boolean;    // Data-statistics panel toggle
  field_visibility?: Record<string, boolean>;  // key = field_id, value = visible
  frozen_field_count?: number;        // Frozen leading columns (int32)
  color_config?: ViewColorConfig;
}

interface SortSpec {
  // WeCom docs show the table labeled "sort_infoes" in one row (typo);
  // the JSON example uses "sort_infos" — the authoritative key.
  sort_infos?: Array<{
    field_id: string;
    desc?: boolean;                   // true = descending
  }>;
}

interface GroupSpec {
  groups?: Array<{
    field_id: string;
    desc?: boolean;
  }>;
}

interface FilterSpec {
  conjunction: FilterConjunction;     // AND / OR across conditions
  conditions: FilterCondition[];
}

type FilterConjunction =
  | "CONJUNCTION_AND"
  | "CONJUNCTION_OR";

// Discriminated by `operator` + value-slot choice. Which value field is populated
// depends on the field's underlying data type (text/number/bool/user/date).
interface FilterCondition {
  field_id: string;
  field_type?: FieldType;             // WeCom docs misspell as "stiring"; actual type is string (FieldType enum)
  operator: FilterOperator;
  string_value?: { value: string[] };        // for text/url/phone/email/location/select fields (option IDs or strings)
  number_value?: { value: number };          // for number/progress fields
  bool_value?: { value: boolean };           // for checkbox fields
  user_value?: { value: string[] };          // for person/created-by/modified-by fields (userids)
  date_time_value?: FilterDateTimeValue;     // for date/created-time/modified-time fields
}

type FilterOperator =
  | "OPERATOR_UNKNOWN"
  | "OPERATOR_IS"
  | "OPERATOR_IS_NOT"
  | "OPERATOR_CONTAINS"
  | "OPERATOR_DOES_NOT_CONTAIN"
  | "OPERATOR_IS_GREATER"
  | "OPERATOR_IS_GREATER_OR_EQUAL"
  | "OPERATOR_IS_LESS"
  | "OPERATOR_IS_LESS_OR_EQUAL"
  | "OPERATOR_IS_EMPTY"
  | "OPERATOR_IS_NOT_EMPTY";

interface FilterDateTimeValue {
  type: FilterDateTimeType;
  value: string[];                    // Used only when type = DATE_TIME_TYPE_DETAIL_DATE; Unix timestamp strings in ms
}

type FilterDateTimeType =
  | "DATE_TIME_TYPE_DETAIL_DATE"      // Specific timestamp(s)
  | "DATE_TIME_TYPE_TODAY"
  | "DATE_TIME_TYPE_TOMORROW"
  | "DATE_TIME_TYPE_YESTERDAY"
  | "DATE_TIME_TYPE_CURRENT_WEEK"
  | "DATE_TIME_TYPE_LAST_WEEK"
  | "DATE_TIME_TYPE_CURRENT_MONTH"
  | "DATE_TIME_TYPE_THE_PAST_7_DAYS"
  | "DATE_TIME_TYPE_THE_NEXT_7_DAYS"
  | "DATE_TIME_TYPE_LAST_MONTH"
  | "DATE_TIME_TYPE_THE_PAST_30_DAYS"
  | "DATE_TIME_TYPE_THE_NEXT_30_DAYS";

interface ViewColorConfig {
  conditions: ViewColorCondition[];
}

interface ViewColorCondition {
  id?: string;                        // Omit on create; required on update to target an existing condition
  type: ViewColorConditionType;
  color: ViewColor;
  condition: FilterCondition;
}

type ViewColorConditionType =
  | "VIEW_COLOR_CONDITION_TYPE_ROW"
  | "VIEW_COLOR_CONDITION_TYPE_COLUMN"
  | "VIEW_COLOR_CONDITION_TYPE_CELL";

// 9 base colors × 3 intensity levels (3/4/5 — 5 is the lightest)
type ViewColor =
  | "fillColorGray_5" | "fillColorGray_4" | "fillColorGray_3"
  | "accentBlueLighten_5" | "accentBlueLighten_4" | "accentBlueLighten_3"
  | "chromeCyanLighten_5" | "chromeCyanLighten_4" | "chromeCyanLighten_3"
  | "chromeMintLighten_5" | "chromeMintLighten_4" | "chromeMintLighten_3"
  | "chromeRedLighten_5" | "chromeRedLighten_4" | "chromeRedLighten_3"
  | "chromeOrangeLighten_5" | "chromeOrangeLighten_4" | "chromeOrangeLighten_3"
  | "chromeAmberLighten_5" | "chromeAmberLighten_4" | "chromeAmberLighten_3"
  | "chromeVioletLighten_5" | "chromeVioletLighten_4" | "chromeVioletLighten_3"
  | "chromePinkLighten_5" | "chromePinkLighten_4" | "chromePinkLighten_3";

// SmartSheet field types. Full enum — 24 values.
// Naming quirks:
//   - `FIELD_TYPE_SELECT` is MULTI-select, `FIELD_TYPE_SINGLE_SELECT` is single-select
//   - `FIELD_TYPE_WWGROUP` / `FIELD_TYPE_AUTONUMBER` have NO underscore separator
//     (but their corresponding property keys DO: `property_ww_group` / `property_auto_number`)
type FieldType =
  | "FIELD_TYPE_TEXT"                 // 文本
  | "FIELD_TYPE_NUMBER"               // 数字
  | "FIELD_TYPE_CHECKBOX"             // 复选框
  | "FIELD_TYPE_DATE_TIME"            // 日期
  | "FIELD_TYPE_IMAGE"                // 图片
  | "FIELD_TYPE_ATTACHMENT"           // 文件
  | "FIELD_TYPE_USER"                 // 人员 / 成员
  | "FIELD_TYPE_URL"                  // 超链接
  | "FIELD_TYPE_SELECT"               // 多选 (multi-select)
  | "FIELD_TYPE_SINGLE_SELECT"        // 单选 (single-select)
  | "FIELD_TYPE_CREATED_USER"         // 创建人
  | "FIELD_TYPE_MODIFIED_USER"        // 最后编辑人
  | "FIELD_TYPE_CREATED_TIME"         // 创建时间
  | "FIELD_TYPE_MODIFIED_TIME"        // 最后编辑时间
  | "FIELD_TYPE_PROGRESS"             // 进度
  | "FIELD_TYPE_PHONE_NUMBER"         // 电话
  | "FIELD_TYPE_EMAIL"                // 邮箱 / 邮件
  | "FIELD_TYPE_REFERENCE"            // 关联 (reference to another sheet/field)
  | "FIELD_TYPE_LOCATION"             // 地理位置
  | "FIELD_TYPE_FORMULA"              // 公式 (computed; read-only)
  | "FIELD_TYPE_CURRENCY"             // 货币
  | "FIELD_TYPE_WWGROUP"              // 群 (WeCom group chat)
  | "FIELD_TYPE_AUTONUMBER"           // 自动编号
  | "FIELD_TYPE_PERCENTAGE"           // 百分数
  | "FIELD_TYPE_BARCODE";             // 条码
```

---

##### Tool: `doc_smartsheet_delete_views`

Deletes one or more views from a sub-sheet. Plural endpoint (`delete_views`) — always a batch operation.

**Request/Response:**

```typescript
interface SmartsheetDeleteViewsRequest {
  docid: string;
  sheet_id: string;
  view_ids: string[];                 // One or more view IDs
}

// Response is plain WeComBaseResponse
```

**Naming asymmetry note**: WeCom's SmartSheet endpoints use inconsistent singular/plural conventions — `add_view` is singular but `delete_views` is plural. The MCP tool names mirror the underlying endpoint.

**Implementation Checklist:**
- Input: `view_ids: z.array(z.string()).min(1)`
- Annotation: `destructiveHint: true`

---

##### Tool: `doc_smartsheet_update_view`

Updates a view's title and/or its property configuration (sort/filter/group/field-visibility/color-coding).

**Request/Response:**

```typescript
interface SmartsheetUpdateViewRequest {
  docid: string;
  sheet_id: string;
  view_id: string;
  view_title?: string;
  property?: ViewProperty;            // Partial update supported — omit fields to retain prior values
}

interface SmartsheetUpdateViewResponse extends WeComBaseResponse {
  view: SmartSheetView;               // Updated view; response `view.property` reflects post-update state
}
```

**Partial-update semantics**: omitting a top-level property field (e.g., `sort_spec`) leaves it unchanged. To clear sort/filter/group, set the corresponding spec to an empty object or empty array — WeCom behavior on explicit empties not fully documented, so verify empirically.

**ViewColor conditions — update vs create**: when modifying an existing color-coding condition, include its `id` in the payload. Omitting `id` creates a new condition. See `ViewColorCondition` in the shared types section.

**Implementation Checklist:**
- Input: PATCH semantics; both `view_title` and `property` optional (at least one must be provided)
- `ViewColorCondition.id`: present = update existing, absent = create new (LLM must decide)
- Annotation: none (write)

---

##### Tool: `doc_smartsheet_get_views`

Lists views within a sub-sheet. Paginated. Optional `view_ids` filter to fetch only specific views. Response items are full `SmartSheetView` objects including `property`.

**Request/Response:**

```typescript
interface SmartsheetGetViewsRequest {
  docid: string;
  sheet_id: string;
  view_ids?: string[];                // Optional — restrict to specific view IDs
  offset?: number;                    // Default 0
  limit?: number;                     // 1..1000. When omitted or 0: returns min(total, 1000).
}

interface SmartsheetGetViewsResponse extends WeComBaseResponse {
  total: number;                      // Total matching views
  has_more: boolean;                  // More pages available
  next: number;                       // Offset for the next page
  views: SmartSheetView[];            // With `property` populated
}
```

**Pagination**: repeat with `offset = next` until `has_more === false`.

**Doc-consistency note**: The `get_views` WeCom documentation page enumerates `ViewType` with only 4 values (missing `VIEW_TYPE_CALENDAR`) and contains a typo `gourp_spec` in the `ViewProperty` table. The authoritative `ViewType` enum is the 5-value version defined under the `doc_smartsheet_add_view` section; the correct `ViewProperty` field name is `group_spec`.

**Implementation Checklist:**
- Input: `limit: z.number().int().min(0).max(1000)` (0 = auto; returns min(total, 1000))
- Pagination: offset-based `total/has_more/next`; `paginateAll` helper available
- Annotation: `readOnlyHint: true`

---

##### Shared Field Types

Field-type ↔ property-key mapping (determines which `property_*` field is required on an AddField):

| `field_type` | Required property field | Notes |
|--------------|-------------------------|-------|
| `FIELD_TYPE_TEXT` | — | No property |
| `FIELD_TYPE_NUMBER` | `property_number` | `NumberFieldProperty` |
| `FIELD_TYPE_CHECKBOX` | `property_checkbox` (optional) | `CheckboxFieldProperty` |
| `FIELD_TYPE_DATE_TIME` | `property_date_time` | `DateTimeFieldProperty` |
| `FIELD_TYPE_IMAGE` | — | No property |
| `FIELD_TYPE_ATTACHMENT` | `property_attachment` (optional) | `AttachmentFieldProperty` |
| `FIELD_TYPE_USER` | `property_user` (optional) | `UserFieldProperty` |
| `FIELD_TYPE_URL` | `property_url` | `UrlFieldProperty` |
| `FIELD_TYPE_SELECT` | `property_select` | `SelectFieldProperty` |
| `FIELD_TYPE_SINGLE_SELECT` | `property_single_select` | `SingleSelectFieldProperty` |
| `FIELD_TYPE_CREATED_USER` | — | No property |
| `FIELD_TYPE_MODIFIED_USER` | — | No property |
| `FIELD_TYPE_CREATED_TIME` | `property_created_time` | `CreatedTimeFieldProperty` |
| `FIELD_TYPE_MODIFIED_TIME` | `property_modified_time` | `ModifiedTimeFieldProperty` |
| `FIELD_TYPE_PROGRESS` | `property_progress` | `ProgressFieldProperty` |
| `FIELD_TYPE_PHONE_NUMBER` | — | No property |
| `FIELD_TYPE_EMAIL` | — | No property |
| `FIELD_TYPE_REFERENCE` | `property_reference` | `ReferenceFieldProperty` |
| `FIELD_TYPE_LOCATION` | `property_location` | `LocationFieldProperty` |
| `FIELD_TYPE_CURRENCY` | `property_currency` | `CurrencyFieldProperty` |
| `FIELD_TYPE_WWGROUP` | `property_ww_group` (optional) | `WwGroupFieldProperty` |
| `FIELD_TYPE_AUTONUMBER` | `property_auto_number` | `AutoNumberFieldProperty` |
| `FIELD_TYPE_PERCENTAGE` | `property_percentage` (optional) | `PercentageFieldProperty` |
| `FIELD_TYPE_BARCODE` | `property_barcode` (optional) | `BarcodeFieldProperty` |

```typescript
// Shared per-type property payload. At most ONE property_* is populated per field,
// matching its field_type (see mapping table above). Used by both AddField (writes)
// and Field (reads); on mutation responses Field may omit all property_* fields.
interface FieldProperties {
  property_number?: NumberFieldProperty;
  property_checkbox?: CheckboxFieldProperty;
  property_date_time?: DateTimeFieldProperty;
  property_attachment?: AttachmentFieldProperty;
  property_user?: UserFieldProperty;
  property_url?: UrlFieldProperty;
  property_select?: SelectFieldProperty;
  property_single_select?: SingleSelectFieldProperty;
  property_created_time?: CreatedTimeFieldProperty;
  property_modified_time?: ModifiedTimeFieldProperty;
  property_progress?: ProgressFieldProperty;
  property_reference?: ReferenceFieldProperty;
  property_location?: LocationFieldProperty;
  property_currency?: CurrencyFieldProperty;
  property_ww_group?: WwGroupFieldProperty;
  property_auto_number?: AutoNumberFieldProperty;
  property_percentage?: PercentageFieldProperty;
  property_barcode?: BarcodeFieldProperty;
}

// Write-side field definition
interface AddField extends FieldProperties {
  field_title: string;                // Column title
  field_type: FieldType;
}

// Read-side field descriptor. On get_fields the property_* fields may be populated
// per the WeCom parameter table; on add_fields / update_fields the response typically
// carries only the basic fields (field_id / field_title / field_type).
interface Field extends FieldProperties {
  field_id: string;
  field_title: string;
  field_type: FieldType;
}

// ── Per-type property shapes ─────────────────────────────────────────────

interface NumberFieldProperty {
  decimal_places?: DecimalPlaces;
  use_separate?: boolean;             // Thousands separator (1,000)
}

interface CheckboxFieldProperty {
  checked?: boolean;                  // Default-checked on new records
}

interface DateTimeFieldProperty {
  format?: DateFormat;
  auto_fill?: boolean;                // Auto-fill current time on record creation
}

interface AttachmentFieldProperty {
  display_mode?: DisplayMode;         // (Note: docs erroneously describe this field as "设置日期格式")
}

interface UserFieldProperty {
  is_multiple?: boolean;              // Allow multiple members
  is_notified?: boolean;              // Notify on add
}

interface UrlFieldProperty {
  type?: LinkType;
}

interface SelectFieldProperty {
  is_quick_add?: boolean;             // Allow adding options while filling (end-user, not API)
  options?: SelectOption[];
}

interface SingleSelectFieldProperty {
  is_quick_add?: boolean;
  options?: SelectOption[];
}

interface SelectOption {
  id: string;                         // Option ID (referenced by records)
  text: string;                       // Display label
  style?: OptionStyle;                // Color code 1..27
}

interface CreatedTimeFieldProperty {
  format?: DateFormat;
}

interface ModifiedTimeFieldProperty {
  format?: DateFormat;
}

interface ProgressFieldProperty {
  decimal_places?: DecimalPlaces;
}

interface ReferenceFieldProperty {
  sub_id?: string;                    // Referenced sub-sheet id; empty = reference self
  filed_id?: string;                  // LITERAL from docs — likely a typo for "field_id" but kept verbatim until verified
  is_multiple?: boolean;
  view_id?: string;
}

interface LocationFieldProperty {
  input_type?: LocationInputType;
}

interface AutoNumberFieldProperty {
  type?: NumberType;
  rules?: NumberRule[];
  reformat_existing_record?: boolean; // Apply to existing records
}

interface NumberRule {
  type: NumberRuleType;
  // For NUMBER_RULE_TYPE_INCR: digit count (string of digit count)
  // For NUMBER_RULE_TYPE_FIXED_CHAR: the literal fixed string
  // For NUMBER_RULE_TYPE_TIME: a CreateTimeFormat value
  value: string;
}

interface CurrencyFieldProperty {
  currency_type?: CurrencyType;
  decimal_places?: DecimalPlaces;
  use_separate?: boolean;
}

interface WwGroupFieldProperty {
  allow_multiple?: boolean;           // Allow linking multiple WeCom group chats
}

interface PercentageFieldProperty {
  decimal_places?: DecimalPlaces;
  use_separate?: boolean;
}

interface BarcodeFieldProperty {
  mobile_scan_only?: boolean;         // Restrict input to mobile camera scan
}

// ── Resolved enum types ──────────────────────────────────────────────────

// -1 = show original (no rounding), 0 = integer, 1..4 = decimal places
type DecimalPlaces = -1 | 0 | 1 | 2 | 3 | 4;

// The following enums are opaque to the MCP layer — values are server-validated
// and we do not switch on them client-side. Declared as `string` (or `number` for
// OptionStyle) with a commented value-summary; full lists in WeCom official docs.
type DateFormat = string;          // 9 Excel-style format strings (e.g. "yyyy-mm-dd", "yyyy/m/d")
type LinkType = string;            // LINK_TYPE_{PURE_TEXT|ICON_TEXT}
type DisplayMode = string;         // DISPLAY_MODE_{LIST|GRID}
type LocationInputType = string;   // LOCATION_INPUT_TYPE_{MANUAL|AUTO}
type NumberType = string;          // NUMBER_TYPE_{INCR|CUSTOM}
type NumberRuleType = string;      // NUMBER_RULE_TYPE_{INCR|FIXED_CHAR|TIME}
type CreateTimeFormat = string;    // YYYYMMDD | YYYYMM | MMDD | YYYY | MM | DD (as NumberRule.value when rule type=TIME)
type OptionStyle = number;         // 1..27 color codes (server-assigned palette)
type CurrencyType = string;        // 25 currency codes: CURRENCY_TYPE_{CNY|USD|EUR|GBP|JPY|KRW|HKD|...}
```

---

##### Tool: `doc_smartsheet_add_fields`

Adds one or more field columns to a sub-sheet. Max 150 fields per sheet.

**Request/Response:**

```typescript
interface SmartsheetAddFieldsRequest {
  docid: string;
  sheet_id: string;
  fields: AddField[];                 // One or more fields; each must populate the property_*
                                      // matching its field_type (see mapping table above)
}

interface SmartsheetAddFieldsResponse extends WeComBaseResponse {
  fields: Field[];                    // Parallel to request.fields; each with assigned field_id
}
```

**Constraints:**
- Total fields per sheet ≤ 150 (request count + existing fields)
- Each `AddField` must set its `property_*` consistent with `field_type` per the mapping table
- `ReferenceFieldProperty.filed_id` — spelled with WeCom's documented (possibly typo'd) key. Verify empirically; if WeCom rejects `filed_id`, try `field_id`.

**Implementation Checklist:**
- Input: `fields` array; per-field discriminator validation via `AddFieldSchema` (§2.9 smartsheet.ts) — exactly one `property_*` matching `field_type`
- Field-type / property mapping: see §4.4 mapping table
- `FieldType`: strict zod enum for writes (24 values; `FIELD_TYPE_FORMULA` read-only and rejected here)
- Sheet-wide 150 field cap enforced server-side
- Annotation: none (write)

---

##### Tool: `doc_smartsheet_delete_fields`

Deletes one or more field columns from a sub-sheet. Irreversible — column data is lost.

**Request/Response:**

```typescript
interface SmartsheetDeleteFieldsRequest {
  docid: string;
  sheet_id: string;
  field_ids: string[];                // One or more field IDs to delete
}

// Response is plain WeComBaseResponse
```

**Implementation Checklist:**
- Input: `field_ids: z.array(z.string()).min(1)`
- Cascades: all cells of the deleted field across all records are removed
- Annotation: `destructiveHint: true`

---

##### Tool: `doc_smartsheet_update_fields`

Updates field titles and/or property configurations in batch. **Cannot change `field_type`** — field type is immutable after creation; use delete + add if a type change is needed.

**Request/Response:**

```typescript
interface SmartsheetUpdateFieldsRequest {
  docid: string;
  sheet_id: string;
  fields: UpdateField[];
}

interface SmartsheetUpdateFieldsResponse extends WeComBaseResponse {
  fields: Field[];                    // Parallel to request.fields; echoes updated basics
}

// UpdateField — similar to AddField but with required field_id and a few extra empty-property slots.
// Constraint: at least one of field_title or property_* must be provided per entry,
// and field_title must differ from the current value when supplied.
// Reuses FieldProperties (defined above) plus 3 empty-object slots for types that carry no property.
interface UpdateField extends FieldProperties {
  field_id: string;                   // Required — identifies the field to update. NOT modifiable.
  field_type: FieldType;              // Required — must match the field's EXISTING type (immutable)
  field_title?: string;               // Optional new title. Cannot equal prior value.

  // Empty placeholders for types that don't carry a property.
  // Docs explicitly show these as `object` with empty content — include them only for completeness.
  property_text?: Record<string, never>;
  property_created_user?: Record<string, never>;
  property_modified_user?: Record<string, never>;
}
```

**Notes:**
- `field_type` is immutable — provide the existing type; WeCom rejects type changes here
- To rename a field AND update properties, set both `field_title` and the matching `property_*`
- Docs use the name `PropertyReference` in the UpdateField parameter table but the shape is identical to `ReferenceFieldProperty` (treated as the same type)

**Implementation Checklist:**
- Input: `UpdateFieldSchema` — `field_id` required; `field_type` must match existing type (immutable); at least one of `field_title`/`property_*` provided
- Cannot rename to same title (WeCom rejects)
- For type-change: delete + add instead
- Annotation: none (write)

---

##### Tool: `doc_smartsheet_get_fields`

Retrieves fields for a sub-sheet. Supports full listing plus three optional filters (view, IDs, titles). Paginated. Response `Field` items may include full `property_*` configuration (unlike add/update responses).

**Request/Response:**

```typescript
interface SmartsheetGetFieldsRequest {
  docid: string;
  sheet_id: string;
  view_id?: string;                   // Optional — restrict to fields visible in a specific view
  field_ids?: string[];               // Optional — filter by field IDs (JSON array)
  field_titles?: string[];            // Optional — filter by field titles (JSON array)
  offset?: number;                    // Default 0
  limit?: number;                     // 1..1000. When omitted or 0: returns min(total, 1000).
}

interface SmartsheetGetFieldsResponse extends WeComBaseResponse {
  total: number;                      // Total matching fields
  fields: Field[];                    // Includes property_* when applicable (see Field shape above)
}
```

**Pagination**: `has_more`/`next` are NOT returned by this endpoint (unlike `get_views`). Compute next page as `offset + fields.length < total`.

**Filter combinations**: `field_ids` and `field_titles` can both be supplied; combination semantics are not documented — prefer a single filter per call when precise behavior matters.

**Implementation Checklist:**
- Input: filters optional; `limit: z.number().int().min(0).max(1000)`
- Pagination: NO `has_more`/`next` — compute from `offset + fields.length < total`
- Response `Field`: includes optional `property_*` per field_type; parse via lenient union for forward-compat
- Annotation: `readOnlyHint: true`

---

##### Tool: `doc_smartsheet_add_records`

Adds one or more records (rows) to a sub-sheet. Batch-capable. WeCom recommends keeping each call ≤ 500 rows.

**Request/Response:**

```typescript
interface SmartsheetAddRecordsRequest {
  docid: string;
  sheet_id: string;
  key_type?: CellValueKeyType;        // Applies to BOTH request values map keys AND response format.
                                      // Default: CELL_VALUE_KEY_TYPE_FIELD_TITLE
  records: AddRecord[];               // Each record.values is keyed by field_title or field_id
}

interface SmartsheetAddRecordsResponse extends WeComBaseResponse {
  records: CommonRecord[];            // Parallel array; each with assigned record_id
}
```

**Sheet-level limits:**
- Total rows per sheet ≤ 100,000
- Total cells per sheet ≤ 15,000,000
- Single-call rows: recommended ≤ 500 (soft cap — hard cap not documented)

**Unwritable field types** — the following 4 field types CANNOT be populated via add_records (server computes these):
- `FIELD_TYPE_CREATED_TIME`
- `FIELD_TYPE_MODIFIED_TIME`
- `FIELD_TYPE_CREATED_USER`
- `FIELD_TYPE_MODIFIED_USER`

Including them in `values` either triggers an error or is silently ignored (WeCom behavior not explicitly documented). Omit them.

**Additional field types likely not supported here** (not listed in the Value-type table; likely computed or not yet supported):
- `FIELD_TYPE_FORMULA` — computed from other cells
- `FIELD_TYPE_REFERENCE` — linked from another sheet
- `FIELD_TYPE_WWGROUP` — WeCom group binding (may require different workflow)
- `FIELD_TYPE_AUTONUMBER` — server-generated

**CellValue construction rule**: look up each field's `field_type` (via `doc_smartsheet_get_fields`), then pick the matching `CellValue` variant from the shared types. Mismatched shape → validation error.

**Key-type consistency**: if `key_type = CELL_VALUE_KEY_TYPE_FIELD_ID`, `records[].values` keys must be field IDs (strings like `"fAbc123"`). Default title-based keying is more LLM-friendly; ID-based is more robust to field renames.

**Required preflight**: `doc_smartsheet_get_fields` — to resolve each field's `field_type` and choose the matching `CellValue` variant. Without field_type knowledge, the LLM cannot construct correctly-shaped cell values.

**Implementation Checklist:**
- Batch: `BATCH_LIMITS.recordAdd = 500` per call (soft cap); `chunkBatch` helper available
- Preflight: `doc_smartsheet_get_fields` for field_type / field_id resolution
- Forbidden fields in `values`: CREATED_TIME / MODIFIED_TIME / CREATED_USER / MODIFIED_USER / FORMULA / REFERENCE / WWGROUP / AUTONUMBER
- `CellValue` discriminator by field_type — caller threads field_type from get_fields
- `key_type` affects both request keys and response shape
- Sheet-wide caps: ≤ 100 000 rows, ≤ 15 000 000 cells (server-enforced)
- Annotation: none (write)

---

##### Tool: `doc_smartsheet_delete_records`

Deletes one or more records (rows) from a sub-sheet. Batch-capable; WeCom recommends ≤ 500 records per call.

**Request/Response:**

```typescript
interface SmartsheetDeleteRecordsRequest {
  docid: string;
  sheet_id: string;
  record_ids: string[];               // Records to delete
}

// Response is plain WeComBaseResponse
```

**Implementation Checklist:**
- Batch: `BATCH_LIMITS.recordDelete = 500`; use `chunkBatch` for larger inputs
- Annotation: `destructiveHint: true`

---

##### Tool: `doc_smartsheet_update_records`

Updates cell values in existing records. Batch-capable; WeCom recommends ≤ 500 records per call. Same field-type restrictions as `add_records` — 4 field types are un-writable.

**Request/Response:**

```typescript
interface SmartsheetUpdateRecordsRequest {
  docid: string;
  sheet_id: string;
  key_type?: CellValueKeyType;        // Default CELL_VALUE_KEY_TYPE_FIELD_TITLE. Applies to request keys AND response keys.
  records: UpdateRecord[];            // Each must identify a record via record_id
}

// UpdateRecord is structurally identical to CommonRecord — both have { record_id, values }.
// Spec treats them as interchangeable.
type UpdateRecord = CommonRecord;

interface SmartsheetUpdateRecordsResponse extends WeComBaseResponse {
  records: CommonRecord[];            // Updated records (shape echoed)
}
```

**Semantics:**
- Only the fields present in `values` are updated; omitted fields retain their current value
- The 4 un-writable field types (CREATED_TIME / MODIFIED_TIME / CREATED_USER / MODIFIED_USER) must be omitted
- Partial update per record: include only the cells you want to change

**CellValue rules**: identical to `add_records` — the shape of each value must match its field's `field_type`. See the shared Record / CellValue types section.

**Required preflight**:
- `doc_smartsheet_get_records` (or prior knowledge) to obtain `record_id` values
- `doc_smartsheet_get_fields` to resolve `field_type` for CellValue construction

**Implementation Checklist:**
- Batch: `BATCH_LIMITS.recordUpdate = 500`; `chunkBatch` available
- Preflight: same as add_records (field types); PLUS get_records for record_ids
- Partial update: only cells in `values` are changed; omitted fields retain current values
- Forbidden field types: same 4 as add_records
- Annotation: none (write)

---

##### Tool: `doc_smartsheet_get_records`

Queries records in a sub-sheet. Rich request: filter by view, by record IDs, column-select, sort, filter-spec, paginate. Responses include full read-shape `FullRecord` with create/update metadata.

**Request/Response:**

```typescript
interface SmartsheetGetRecordsRequest {
  docid: string;
  sheet_id: string;
  view_id?: string;                   // Optional — filter to records visible in this view
  record_ids?: string[];              // Optional — fetch specific records by ID
  key_type?: CellValueKeyType;        // Default CELL_VALUE_KEY_TYPE_FIELD_TITLE
  field_titles?: string[];            // Optional column select; valid when key_type = FIELD_TITLE
  field_ids?: string[];               // Optional column select; valid when key_type = FIELD_ID
  sort?: RecordSort[];                // Multi-field sort. MUTUALLY EXCLUSIVE with filter_spec.
  offset?: number;                    // Default 0
  limit?: number;                     // 1..1000. When omitted or 0: returns min(total, 1000).
  ver?: number;                       // Optional version number to assert freshness
  filter_spec?: FilterSpec;           // Reuses ViewProperty's FilterSpec.
                                      // MUTUALLY EXCLUSIVE with sort.
}

interface SmartsheetGetRecordsResponse extends WeComBaseResponse {
  total: number;                      // Total matching records
  has_more: boolean;
  next: number;                       // Offset for next page
  records: FullRecord[];              // Full records with metadata
  ver: number;                        // Current version number
}
```

**Mutual-exclusion constraint**: `filter_spec` and `sort` cannot be set in the same request. Pick one:
- Use `sort` alone for ordered reads without filtering
- Use `filter_spec` alone for filtered reads (server-side ordering comes from the view default)
- To combine filter + sort, set up a view with the desired filter and sort, then query with `view_id`

**Column selection**:
- `field_titles` works only when `key_type = CELL_VALUE_KEY_TYPE_FIELD_TITLE`
- `field_ids` works only when `key_type = CELL_VALUE_KEY_TYPE_FIELD_ID`
- Passing both simultaneously (or the mismatched one) triggers validation error or is silently ignored

**Version field**: `ver` in the response is the current smartsheet version. Pass the same or earlier version on a subsequent request if needed for consistency; WeCom does not currently document strict version-check semantics.

**`FullRecord` vs `CommonRecord`**: `get_records` returns `FullRecord` (includes timestamps + creator/updater names). `add_records` and `update_records` return `CommonRecord` (basic shape only).

**Implementation Checklist:**
- Input: `filter_spec` and `sort` mutually exclusive (enforce via zod refinement `conditionalEnumRefinement`)
- `field_titles` ↔ `field_ids` selection bound to `key_type` (tool-level validation)
- Pagination: `total/has_more/next` triple; `paginateAll` helper available
- Response: `FullRecord[]` — richer than add/update's `CommonRecord`; `CellValue` includes read-only variants (REFERENCE / AUTONUMBER)
- `CellUserValue` on read: use `id_type` to interpret user_id vs tmp_external_userid vs agentid
- Annotation: `readOnlyHint: true`

---

##### Shared Field Group Types

```typescript
// A field group organizes fields into named collections within a sheet.
// Constraints:
//   - ≤ 150 field groups per sheet
//   - ≤ 150 fields per group
//   - A field belongs to at most ONE group at a time (exclusive membership)
interface FieldGroup {
  field_group_id: string;
  name: string;                       // Group display name (unique within the sheet)
  children: FieldGroupMember[];
}

interface FieldGroupMember {
  field_id: string;
}
```

---

##### Tool: `doc_smartsheet_add_field_group`

Creates a field group in a sub-sheet, optionally pre-populating it with member fields. Name must be unique within the sheet.

**Request/Response:**

```typescript
interface SmartsheetAddFieldGroupRequest {
  docid: string;
  sheet_id: string;
  name: string;                       // Required — must be unique within the sheet
  children?: FieldGroupMember[];      // Optional initial members
}

interface SmartsheetAddFieldGroupResponse extends WeComBaseResponse {
  field_group: FieldGroup;
}
```

**Constraints:**
- `name` cannot duplicate an existing group's name in the same sheet
- Sheet-wide cap: ≤ 150 field groups
- Per-group cap: ≤ 150 fields
- Each `field_id` listed in `children` must not already be a member of another group (exclusive membership) — moving a field into this group requires removing it from its current group first

**Implementation Checklist:**
- Input: `name: z.string().min(1)`; `children` optional
- Exclusive-membership: preflight via `doc_smartsheet_get_field_groups` to verify no overlap
- Annotation: none (write)

---

##### Tool: `doc_smartsheet_delete_field_groups`

Deletes one or more field groups. Member fields themselves are NOT deleted — they become ungrouped (free-floating in the sheet) after the group is removed.

**Request/Response:**

```typescript
interface SmartsheetDeleteFieldGroupsRequest {
  docid: string;
  sheet_id: string;
  field_group_ids: string[];          // One or more group IDs to delete
}

// Response is plain WeComBaseResponse
```

**Semantics**: fields inside a deleted group survive as ungrouped fields. Field data is preserved. To delete fields themselves, use `doc_smartsheet_delete_fields`.

**Implementation Checklist:**
- Input: `field_group_ids: z.array(z.string()).min(1)`
- Batch: no explicit cap documented
- Annotation: `destructiveHint: true`

---

##### Tool: `doc_smartsheet_update_field_group`

Updates a field group's name and/or member list. Singular endpoint — updates exactly one group per call. Naming follows the View pattern (add/update singular; delete/get plural).

**Request/Response:**

```typescript
interface SmartsheetUpdateFieldGroupRequest {
  docid: string;
  sheet_id: string;
  field_group_id: string;             // Required — which group to update
  name?: string;                      // Optional new name. Must not duplicate another group's name.
  children?: FieldGroupMember[];      // Optional replacement membership list
}

interface SmartsheetUpdateFieldGroupResponse extends WeComBaseResponse {
  field_group: FieldGroup;            // Full post-update group state
}
```

**Membership-replacement semantics** (observed from the shape; not explicitly documented):
- When `children` is supplied, it is treated as the complete new member list (not a delta). Fields omitted from the new list leave the group.
- Exclusive-membership rule still applies: a field_id cannot already belong to another group (will error or that group's membership shifts — WeCom behavior not fully documented).
- Omitting `children` leaves the current members untouched.

**Constraints:** same as `add_field_group` — ≤ 150 fields per group, name uniqueness within sheet.

**Implementation Checklist:**
- Input: at least one of `name`/`children` should be provided (refine required)
- `children` = full replacement (not delta)
- Annotation: none (write)

---

##### Tool: `doc_smartsheet_get_field_groups`

Lists field groups in a sub-sheet. Paginated. No filter options beyond pagination.

**Request/Response:**

```typescript
interface SmartsheetGetFieldGroupsRequest {
  docid: string;
  sheet_id: string;
  offset?: number;                    // Default 0
  limit?: number;                     // Page size (upper bound not explicitly documented)
}

interface SmartsheetGetFieldGroupsResponse extends WeComBaseResponse {
  total: number;                      // Total field groups in the sheet
  has_more: boolean;
  next: number;                       // Offset for next page
  field_groups: FieldGroup[];
}
```

**Pagination**: standard `has_more`/`next` pattern (same as `get_views` / `get_records`).

**Implementation Checklist:**
- Pagination: `total/has_more/next` triple
- No filter options
- Annotation: `readOnlyHint: true`

---

##### Shared Content Permission Types

The SmartSheet content-permission subsystem lets you restrict how document members interact with specific sheets, fields, records, and views. Per smartsheet:
- Exactly ONE **all-member rule** (type=1) applies to every member by default
- Up to **20 extra-permission rules** (type=2), each scoped to up to **50 members**

```typescript
// Rule type — type=1 is unique per smartsheet; type=2 can have up to 20 instances
type ContentRuleType =
  | 1      // 全员权限 (all-member rule)
  | 2;     // 额外权限 (extra rule, member-scoped)

// Sheet-level privilege
type SheetPriv =
  | 1      // 全部权限 (full control)
  | 2      // 可编辑 (edit)
  | 3      // 仅浏览 (view-only)
  | 4;     // 无权限 (no access)

// Whether field-level rules apply to all fields or a subset
type FieldRangeType =
  | 1      // 所有字段 (applies to all fields)
  | 2;     // 部分字段 (field_rule_list specifies per-field rules)

// Whether record-level rules apply to all records or a conditional subset
type RecordRangeType =
  | 1      // 全部记录 (all records)
  | 2      // 满足任意条件 (any condition matches)
  | 3;     // 满足全部条件 (all conditions match)

// Record filter operator types
type ContentRecordOper =
  | 1      // 包含自己 (person field: includes the acting user)
  | 2      // 包含 value
  | 3      // 不包含 value
  | 4      // 等于 value
  | 5      // 不等于 value
  | 6      // 为空
  | 7;     // 非空

// What happens to records that do NOT match the record_priv conditions
type OtherPriv =
  | 1      // 不可编辑 (cannot edit)
  | 2;     // 不可查看 (cannot view)

// Per-field privilege
interface FieldRule {
  field_id: string;
  field_type: FieldType;
  can_edit: boolean;
  can_insert: boolean;                // Ability to fill on first submit
  can_view: boolean;
}

// Default rule applied to fields not explicitly listed in field_rule_list
// (and to fields added later). REQUIRED when type=1 (all-member rule);
// MUST be OMITTED when type=2 (extra rule).
interface FieldDefaultRule {
  can_edit: boolean;
  can_insert: boolean;
  can_view: boolean;
}

interface FieldPriv {
  field_range_type: FieldRangeType;
  field_rule_list?: FieldRule[];      // Required when field_range_type=2
  field_default_rule?: FieldDefaultRule;  // Required on all-member rules; forbidden on extra rules
}

// Per-record privilege
interface RecordConditionRule {
  field_id: string;                   // Only USER, SINGLE_SELECT, SELECT supported.
                                      // Special literal "CREATED_USER" means "record creator"
  field_type?: FieldType;             // Omit when field_id="CREATED_USER"; required otherwise
  oper_type: ContentRecordOper;
  value?: string[];                   // option_ids for SELECT/SINGLE_SELECT; required for oper_type 2-5
}

interface RecordPriv {
  record_range_type: RecordRangeType;
  record_rule_list?: RecordConditionRule[];  // Required when record_range_type=2 or 3
  other_priv?: OtherPriv;                    // Fallback permission for non-matching records
}

// Per-sheet configuration within a rule
interface SheetContentPriv {
  sheet_id: string;
  priv: SheetPriv;
  can_insert_record?: boolean;        // Only meaningful when priv=2 (editable)
  can_delete_record?: boolean;        // Only meaningful when priv=2
  can_create_modify_delete_view?: boolean;
  field_priv?: FieldPriv;
  record_priv?: RecordPriv;           // Required when priv=2 or priv=3
  clear?: boolean;                    // When true: reset this sheet's custom rule back to defaults
}

// A complete permission rule
interface ContentRule {
  rule_id?: number;                   // uint32. Required when type=2, absent for type=1
  type: ContentRuleType;
  name?: string;                      // Only meaningful when type=2 (extra rule display name)
  priv_list: SheetContentPriv[];
}
```

---

##### Tool: `doc_smartsheet_get_content_priv`

Queries content-permission rules. Pass `type=1` for the all-member rule or `type=2` with `rule_id_list` to fetch specific extra rules.

**Request/Response:**

```typescript
interface SmartsheetContentPrivGetRequest {
  docid: string;
  type: ContentRuleType;              // 1 = all-member (unique), 2 = extra rules
  rule_id_list?: number[];            // Required (in practice) when type=2 — list of extra rule IDs to fetch
}

interface SmartsheetContentPrivGetResponse extends WeComBaseResponse {
  rule_list: ContentRule[];
}
```

**Implementation Checklist:**
- Input: `type: z.enum([1, 2])`; when type=2, `rule_id_list` required in practice
- Annotation: `readOnlyHint: true`

---

##### Tool: `doc_smartsheet_update_content_priv`

Sets the per-sheet privilege configuration for either the all-member rule or a specific extra rule. To modify an extra rule's roster of members, use `doc_smartsheet_update_content_priv_rule_members` instead.

**Request/Response:**

```typescript
interface SmartsheetContentPrivUpdateRequest {
  docid: string;
  type: ContentRuleType;
  rule_id?: number;                   // Required when type=2
  name?: string;                      // Rename an extra rule (type=2 only)
  priv_list?: SheetContentPriv[];     // Per-sheet privilege configuration to apply
}

// Response is plain WeComBaseResponse
```

**Key shape rules** (from the WeCom doc):
- `type=1` (all-member): `field_priv.field_default_rule` is REQUIRED for every field_priv entry
- `type=2` (extra): `field_priv.field_default_rule` MUST be OMITTED
- `priv_list[].clear = true` resets a specific sheet's rule to its default configuration — useful for removing a custom override without deleting the whole rule
- `can_insert_record` / `can_delete_record` only apply when `priv=2`; ignored otherwise
- `record_priv` is REQUIRED when `priv=2` or `priv=3`; must be omitted otherwise
- Record-condition `field_id` accepts a special literal `"CREATED_USER"` meaning "the record's creator" — useful for "members can only see/edit their own records" patterns

**Implementation Checklist:**
- Input: `conditionalEnumRefinement` — type=1 REQUIRES field_default_rule; type=2 FORBIDS it
- `rule_id` required when type=2
- Record condition literals: `"CREATED_USER"` for record-creator match (treat as reserved string, NOT a field_id)
- Annotation: none (write)

---

##### Tool: `doc_smartsheet_create_content_priv_rule`

Creates a new empty extra-permission rule. Returns the assigned `rule_id`. After creation, configure per-sheet privileges via `content_priv_update` and assign members via `content_priv_update_rule_members`.

**Request/Response:**

```typescript
interface SmartsheetContentPrivCreateRuleRequest {
  docid: string;
  name: string;                       // Rule display name; must be unique within this smartsheet
}

interface SmartsheetContentPrivCreateRuleResponse extends WeComBaseResponse {
  rule_id: number;                    // uint32 — use as `rule_id` in subsequent rule operations
}
```

**Typical workflow** for a new extra rule:
1. `content_priv_create_rule` → receive `rule_id`
2. `content_priv_update` with `type=2, rule_id, priv_list=[...]` → configure sheet/field/record permissions
3. `content_priv_update_rule_members` with `add_member_range` → assign members to the rule

**Implementation Checklist:**
- Input: `name: z.string().min(1)`
- Returns bare `rule_id` — handler surfaces for threading into update_rule_members
- Sheet-wide cap: ≤ 20 extra rules
- Annotation: none (write)

---

##### Tool: `doc_smartsheet_update_content_priv_rule_members`

Adds and/or removes members from an extra-permission rule. Batch-capable in both directions. Each extra rule can have at most 50 members total.

**Request/Response:**

```typescript
interface SmartsheetContentPrivUpdateRuleMembersRequest {
  docid: string;
  rule_id: number;                    // Target extra rule
  add_member_range?: { userid_list?: string[] };
  del_member_range?: { userid_list?: string[] };
}

// Response is plain WeComBaseResponse
```

**Member cap**: per-rule members ≤ 50 (sum of pre-existing + newly added − removed must stay within the cap).

**Implementation Checklist:**
- Input: at least one of `add_member_range`/`del_member_range` required
- Per-rule cap: ≤ 50 members (pre-check via get before adding to avoid partial failures)
- Annotation: none (write)

---

##### Tool: `doc_smartsheet_delete_content_priv_rule`

Deletes one or more extra-permission rules in batch. Does NOT delete the all-member rule (type=1 cannot be removed).

**Request/Response:**

```typescript
interface SmartsheetContentPrivDeleteRuleRequest {
  docid: string;
  rule_id_list: number[];             // One or more extra rule IDs to delete
}

// Response is plain WeComBaseResponse
```

**Implementation Checklist:**
- Input: `rule_id_list: z.array(z.number().int()).min(1)`
- Cannot delete the all-member rule (type=1); only type=2 rules
- Annotation: `destructiveHint: true`

---

#### Form Tools (6)

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `doc_create_form` | `create_form` | Create a collection form with custom question list and access/repeat settings. **Write-through**: caches `formid + form_title + created_at`. | — |
| `doc_modify_form` | `modify_form` | Replace form questions OR settings (discriminated by `oper`). **Write-through**: on `oper=1` (title/questions), updates cached `form_title`. | — |
| `doc_get_form_info` | `get_form_info` | Get form configuration and settings. **Write-through**: opportunistic cache upsert including form metadata. | `readOnlyHint` |
| `doc_get_form_statistic` | `get_form_statistic` | Get form submission statistics | `readOnlyHint` |
| `doc_get_form_answer` | `get_form_answer` | Get form responses/answers | `readOnlyHint` |
| `doc_evict_form_cache` | (local — no API call) | Remove a form entry from the LOCAL MCP cache. Forms cannot be deleted via WeCom API (only admin UI) — same cache-sync pattern as `approval_evict_template_cache`. | `destructiveHint` |

Forms (收集表) are a distinct entity from docs/sheets/smartsheets — identified by `formid`, not `docid`. Created via this dedicated endpoint, not via `doc_create`.

---

##### Shared Form Types

```typescript
// Question reply types (reply_type). NOTE: enum has gaps — unused values (4, 6-8, 12-13, 20-21) are reserved.
type FormReplyType =
  | 1      // 文本 (text)
  | 2      // 单选 (single select)
  | 3      // 多选 (multi select)
  | 5      // 位置 (location)
  | 9      // 图片 (image)
  | 10     // 文件 (file)
  | 11     // 日期 (date)
  | 14     // 时间 (time)
  | 15     // 下拉列表 (dropdown — uses option_item like select)
  | 16     // 体温 (temperature)
  | 17     // 签名 (signature)
  | 18     // 部门 (department)
  | 19     // 成员 (member)
  | 22;    // 时长 (duration)

// Option for single/multi-select/dropdown questions
interface FormOptionItem {
  key: number;                        // 1, 2, 3, ...
  value: string;                      // Option display text
  status: 1 | 2;                      // 1 = normal, 2 = deleted
}

// A single question
interface FormQuestionItem {
  question_id: number;                // Starts at 1; starts at 2 for "family-school" (家校) forms
  title: string;
  pos: number;                        // Display order (1-based)
  status: 1 | 2;                      // 1 = normal, 2 = deleted
  reply_type: FormReplyType;
  must_reply: boolean;
  note?: string;
  placeholder?: string;
  option_item?: FormOptionItem[];     // Required for reply_type 2 (radio), 3 (checkbox), 15 (dropdown)
  question_extend_setting?: QuestionExtendSetting;
}

// Per-question extended settings — only ONE sub-field applies based on reply_type
interface QuestionExtendSetting {
  text_setting?: TextQuestionSetting;           // reply_type = 1
  radio_setting?: RadioQuestionSetting;         // reply_type = 2
  checkbox_setting?: CheckboxQuestionSetting;   // reply_type = 3
  location_setting?: LocationQuestionSetting;   // reply_type = 5
  image_setting?: ImageQuestionSetting;         // reply_type = 9
  file_setting?: FileQuestionSetting;           // reply_type = 10
  date_setting?: DateQuestionSetting;           // reply_type = 11
  time_setting?: TimeQuestionSetting;           // reply_type = 14
  temperature_setting?: TemperatureQuestionSetting;  // reply_type = 16
  department_setting?: DeptQuestionSetting;     // reply_type = 18
  member_setting?: MemberQuestionSetting;       // reply_type = 19
  duration_setting?: DurationQuestionSetting;   // reply_type = 22
  // No extend settings documented for dropdown (15) and signature (17)
}

// ── Per-type question settings ────────────────────────────────────────────

interface TextQuestionSetting {
  validation_type?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  // 0 = 字符个数 (char count), 1 = 数字 (number), 2 = 电子邮箱, 3 = 网址,
  // 4 = 身份证, 5 = 手机号 (CN), 6 = 固定电话
  validation_detail?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
  // validation_type=0: 1 ≤ N, 2 ≥ N, 3 = N (require char_len > 0, max 4000)
  // validation_type=1: 4 no limit, 5 >, 6 ≥, 7 <, 8 ≤, 9 in range, 10 not in range, 11 integer
  char_len?: number;
  number_min?: number;                // double
  number_max?: number;
}

interface RadioQuestionSetting {
  add_other_option?: boolean;         // Add "Other" option
}

interface CheckboxQuestionSetting {
  add_other_option?: boolean;
  type?: 0 | 1 | 2 | 3;               // 0 = no limit, 1 = at least, 2 = at most, 3 = exactly
  number?: number;                    // Required when type 1/2/3 and > 0. Not to exceed option_item length.
}

interface LocationQuestionSetting {
  location_type?: 0 | 1 | 2 | 3 | 4;  // 0 = province/city/district/street+detail, 1 = p/c, 2 = p/c/d, 3 = p/c/d/s, 4 = auto-locate
  distance_type?: 0 | 1 | 2 | 3;      // 0 = current, 1 = 100m, 2 = 200m, 3 = 300m. Only applicable when location_type=4.
}

interface ImageQuestionSetting {
  camera_only?: boolean;
  upload_image_limit?: UploadLimit;
}

interface FileQuestionSetting {
  upload_file_limit?: UploadLimit;
}

// Shared upload limit config
interface UploadLimit {
  count_limit_type?: 0 | 1;           // 0 = exactly count, 1 = up to count
  count?: number;                     // Default 9, range [1, 9]
  max_size?: number;                  // Per-file size cap in MB; omit = unlimited; max settable = 3000
}

interface DateQuestionSetting {
  date_format_type?: 0 | 1 | 2;       // 0 = y/m/d/h/m, 1 = y/m/d, 2 = y/m
}

interface TimeQuestionSetting {
  time_format_type?: 0 | 1;           // 0 = hh:mm, 1 = hh:mm:ss
}

interface TemperatureQuestionSetting {
  unit_type?: 0 | 1;                  // 0 = °C, 1 = °F
}

interface DeptQuestionSetting {
  allow_multiple_selection?: boolean;
}

interface MemberQuestionSetting {
  allow_multiple_selection?: boolean;
}

interface DurationQuestionSetting {
  time_scale?: 1 | 2;                 // 1 = by day, 2 = by hour
  date_type?: 1 | 2;                  // 1 = natural days, 2 = work days (skip weekends + CN holidays)
  day_range?: number;                 // Hours per day, applicable when time_scale=2. Range [1, 24], default 24
}

// ── Form-level settings ───────────────────────────────────────────────────

interface FormSetting {
  fill_out_auth?: FillOutAuth;
  fill_in_range?: FillInRange;        // Required when timed_repeat_info.enable=true
  setting_manager_range?: { userids?: string[] };  // Form admins (userid-only, no departments)
  timed_repeat_info?: TimedRepeatInfo;
  allow_multi_fill?: boolean;         // Default false
  timed_finish?: number;              // Scheduled close timestamp. Mutually exclusive with timed_repeat (repeat wins)
  can_anonymous?: boolean;
  can_notify_submit?: boolean;
}

type FillOutAuth =
  | 0      // 所有人 (everyone) — default
  | 1      // 企业内指定人/部门 (specific users/departments)
  | 4;     // 家校所有范围 (family-school all scope) — niche school scenario

interface FillInRange {
  userids?: string[];
  departmentids?: number[];           // uint64
}

interface TimedRepeatInfo {
  enable: boolean;
  remind_time?: number;               // Unix timestamp of FIRST reminder; subsequent reminders derive from repeat_type
  repeat_type?: RepeatType;
  week_flag?: number;                 // Bitmask (only when repeat_type=0).
                                      // bit 0 = 周一, bit 1 = 周二, ..., bit 5 = 周六, bit 6 = 周日.
                                      // e.g. 96 = bits 5+6 = Sat+Sun
  skip_holiday?: boolean;             // Only when repeat_type=1
  day_of_month?: number;              // 1..31, only when repeat_type=2
  fork_finish_type?: ForkFinishType;  // Catch-up policy
}

type RepeatType =
  | 0      // 每周 (weekly) — pair with week_flag
  | 1      // 每天 (daily)
  | 2;     // 每月 (monthly) — pair with day_of_month

type ForkFinishType =
  | 0      // 允许 (catch-up allowed anytime)
  | 1      // 仅当天 (same day only)
  | 2      // 最后五天内 (within last 5 days)
  | 3      // 一个月内 (within 1 month)
  | 4;     // 下一次生成前 (before next generation)

// Full form definition
interface FormInfo {
  form_title: string;
  form_desc?: string;
  form_header?: string;               // Banner image URL
  form_question: { items: FormQuestionItem[] };   // ≤ 200 questions
  form_setting?: FormSetting;
}
```

---

##### Tool: `doc_create_form`

Creates a new collection form. Questions can use 14 different reply types, each with its own extended settings. Returns a `formid` (distinct from `docid` — see the ID taxonomy note under `doc_rename`).

**Request/Response:**

```typescript
interface DocCreateFormRequest {
  spaceid?: string;                   // Target space; paired with fatherid
  fatherid?: string;                  // Parent folder; use spaceid for root
  form_info: FormInfo;
}

interface DocCreateFormResponse extends WeComBaseResponse {
  formid: string;                     // Form ID — persists for all subsequent form operations
}
```

**Constraints:**
- `form_question.items.length` ≤ 200
- `question_id` starts at 1 (or 2 for 家校 forms)
- For select/multi/dropdown questions (reply_type 2/3/15), `option_item` must be populated
- For image/file questions, `upload_image_limit`/`upload_file_limit` cap count at 9 and per-file size at 3000 MB
- When `timed_repeat_info.enable = true`, `fill_in_range` is required
- `timed_finish` and `timed_repeat_info` are mutually exclusive; if both set, repeat takes precedence

**ID taxonomy reminder**: forms use `formid`, not `docid`. `doc_rename` and `doc_delete` accept `formid` as an XOR alternative to `docid`, but most other endpoints (get_info, edit_content, etc.) do NOT accept formid. Forms have their own dedicated get/stat/answer endpoints.

**Implementation Checklist:**
- Input: `form_info.form_question.items.length ≤ 200`
- Per-question: `QuestionExtendSettingSchema` discriminated by `reply_type`; for select/multi/dropdown (2/3/15), `option_item` required
- `fill_in_range` REQUIRED when `timed_repeat_info.enable=true` (conditional refinement)
- `timed_finish` vs `timed_repeat_info` mutually exclusive (repeat wins if both)
- Image/file upload caps: count ≤ 9, size ≤ 3000 MB per file
- Annotation: none (write)

---

##### Tool: `doc_modify_form`

Replaces either a form's question list OR its settings, discriminated by `oper`. Full-replacement semantics per discriminator: `oper=1` replaces ALL questions; `oper=2` replaces the settings object.

**Request/Response:**

```typescript
interface DocModifyFormRequest {
  oper: 1 | 2;                        // 1 = replace questions (+ title/desc/header), 2 = replace settings
  formid: string;

  // Used when oper=1 (other fields ignored)
  form_info?: {
    form_title?: string;
    form_desc?: string;
    form_header?: string;
    form_question?: { items: FormQuestionItem[] };

    // Used when oper=2 (other form_info fields ignored)
    form_setting?: FormSettingModify;
  };
}

// Response is plain WeComBaseResponse
```

**`FormSettingModify`** — narrower than `FormSetting` on create:

```typescript
// Same shape as FormSetting but fill_out_auth excludes "家校" (4) — not settable here.
// If the form is currently type-4 (family-school scope), fill_out_auth cannot be modified at all.
interface FormSettingModify extends Omit<FormSetting, "fill_out_auth"> {
  fill_out_auth?: 0 | 1;              // NOTE: only 0 (all) or 1 (specific). Cannot set to 4 (family-school).
}
```

**Read/write asymmetry on `fill_out_auth`:**

| Context | Allowed values |
|---------|----------------|
| `doc_create_form` | 0, 1, 4 |
| `doc_get_form_info` response | 0, 1, 4 |
| `doc_modify_form` (oper=2) | 0, 1 — cannot set 4 |

Forms that were created with `fill_out_auth=4` cannot have `fill_out_auth` modified via this endpoint at all.

**Replacement semantics:**
- `oper=1` + `form_question.items` → the submitted array becomes the new full question list (mark deleted questions via `status: 2`)
- `oper=1` + `form_title`/`form_desc`/`form_header` → each is independently patchable (omitted = unchanged)
- `oper=2` + `form_setting` → submitted settings replace prior values; sub-fields inside `form_setting` behave as full replacements

**Common pitfalls:**
- Don't mix questions and settings in one call — use two calls with different `oper` values
- `fill_out_auth` in `form_setting` is required (per doc's `是` marking) when oper=2
- Deleted questions/options should be marked with `status: 2`, not omitted from the list

**Implementation Checklist:**
- Input: `oper: z.enum([1, 2])`; conditional refinement — oper=1 replaces questions + title/desc/header, oper=2 replaces form_setting
- `fill_out_auth` on oper=2 restricted to `z.enum([0, 1])` (cannot set 4=family-school)
- Deleted items: mark with `status: 2`, do NOT omit
- Annotation: none (write)

---

##### Tool: `doc_get_form_info`

Returns a form's full configuration: title/description/header, questions, settings, and any repetition-cycle IDs that have been generated.

**Request/Response:**

```typescript
interface DocGetFormInfoRequest {
  formid: string;
}

interface DocGetFormInfoResponse extends WeComBaseResponse {
  form_info: FormInfoRead;
}

// Read-side form info — extends FormInfo with formid + repeated_id
interface FormInfoRead extends FormInfo {
  formid: string;
  form_setting?: FormSettingRead;     // Read-side settings include timestamps in timed_repeat_info
  repeated_id?: string[];             // Cycle IDs generated by timed_repeat. Required input for get_form_answer
                                      // on periodic forms to specify which cycle's answers to fetch.
}

// Read-side FormSetting — timed_repeat_info adds rule_ctime/rule_mtime timestamps
interface FormSettingRead extends Omit<FormSetting, "timed_repeat_info"> {
  timed_repeat_info?: TimedRepeatInfoRead;
}

interface TimedRepeatInfoRead extends TimedRepeatInfo {
  rule_ctime?: number;                // Unix timestamp, rule creation time (read-only)
  rule_mtime?: number;                // Unix timestamp, rule last-modified time (read-only)
}
```

**`repeated_id` purpose**: when `timed_repeat_info.enable=true`, WeCom generates a new "cycle" each period. Each cycle has its own ID. `doc_get_form_answer` accepts a `repeated_id` to fetch answers for a specific cycle. Non-repeating forms have an empty/missing `repeated_id` array.

**Read/write asymmetry summary for forms:**

| Field | create (`FormInfo`) | modify oper=1 | modify oper=2 | get_info (`FormInfoRead`) |
|-------|---------------------|---------------|---------------|---------------------------|
| `formid` | — (server assigns) | — | — | ✓ |
| `form_setting.fill_out_auth` | 0 \| 1 \| 4 | — | 0 \| 1 | 0 \| 1 \| 4 |
| `timed_repeat_info.rule_ctime/mtime` | — | — | — | ✓ (read-only) |
| `repeated_id` | — | — | — | ✓ (when repetition enabled) |

**Implementation Checklist:**
- Input: `formid: z.string()`
- Response: `FormInfoRead` — includes read-only `rule_ctime`/`rule_mtime` in timed_repeat_info and `repeated_id[]` array for periodic forms
- Annotation: `readOnlyHint: true`

---

##### Tool: `doc_get_form_statistic`

Returns submission statistics and (optionally) either the list of users who HAVE submitted or those who have NOT. Three operation modes via `req_type`.

**Request/Response:**

```typescript
interface DocGetFormStatisticRequest {
  repeated_id: string;                // REQUIRED. Cycle ID from doc_get_form_info.repeated_id.
                                      // For non-repeating forms, still required — there is a single cycle.
  req_type: FormStatReqType;
  start_time?: number;                // Required when req_type=2. Unix timestamp of day start (00:00:00).
  end_time?: number;                  // Required when req_type=2. Unix timestamp of day end (23:59:59).
  limit?: number;                     // Pagination batch size; max 10_000. Used with req_type=2|3.
  cursor?: number;                    // Pagination cursor; omit on first call. Used with req_type=2|3.
}

type FormStatReqType =
  | 1      // Stats only (no user lists)
  | 2      // Stats + submitted users list (time-ranged)
  | 3;     // Stats + un-submitted users list (only meaningful for forms with fill_out_auth=1 or 4)

interface DocGetFormStatisticResponse extends WeComBaseResponse {
  // Always returned (all req_types)
  fill_cnt: number;                   // Total submissions so far
  fill_user_cnt: number;              // Unique submitters so far
  unfill_user_cnt: number;            // Unique users who have NOT yet submitted (within allowed fill-in range)

  // req_type = 2 only
  submit_users?: FormSubmitUser[];

  // req_type = 3 only
  unfill_users?: FormUnfillUser[];

  // Pagination — only populated for req_type = 2 or 3
  has_more?: boolean;
  cursor?: number;                    // Cursor for next page (pass as request's `cursor`)
}

// Submitted-user entry. Either userid (internal) or tmp_external_userid (external) — NOT both.
// All three identity fields are ABSENT for anonymous submissions.
interface FormSubmitUser {
  userid?: string;                    // Internal member
  tmp_external_userid?: string;       // External user temp ID
  user_name?: string;                 // Display name
  submit_time: number;                // Submission Unix timestamp
  answer_id: number;                  // Answer ID — use with doc_get_form_answer
}

interface FormUnfillUser {
  userid: string;                     // Always internal members (external users can't be "tracked" as unfilled)
  user_name: string;
}
```

**Mode-specific constraints:**

| req_type | `start_time`/`end_time` | `limit`/`cursor` | Returns |
|----------|------------------------|------------------|---------|
| 1 | ignored | ignored | stats only |
| 2 | REQUIRED (day-granular timestamps) | optional pagination | stats + `submit_users` |
| 3 | ignored | optional pagination | stats + `unfill_users` (empty if no fill-in-range restriction) |

**`req_type=3` semantics**: un-submitted lists are only meaningful when the form restricts who can fill it out (`fill_out_auth = 1` or `4`). For open forms (`fill_out_auth = 0`), the "unsubmitted" set is effectively unbounded, and WeCom returns an empty list.

**Anonymous-submission handling**: when `can_anonymous = true` and a user submitted anonymously, their `FormSubmitUser` entry has NO `userid` / `tmp_external_userid` / `user_name` — only `submit_time` and `answer_id`. Downstream `doc_get_form_answer` still works via the `answer_id`.

**Pagination flow**: start with no cursor; subsequent calls pass the `cursor` from the prior response. Continue until `has_more: false`.

**Implementation Checklist:**
- Input: `req_type: z.enum([1, 2, 3])`
- Conditional: when req_type=2, `start_time`/`end_time` REQUIRED and aligned via `alignToDayStart`/`alignToDayEnd` (§2.8.6)
- Pagination: `limit ≤ 10_000`; cursor-based
- Response: `FormSubmitUser` omits identity fields for anonymous submissions (userid / tmp_external_userid / user_name all absent)
- `req_type=3` returns empty unfilled list for `fill_out_auth=0` forms (no fill-in-range restriction)
- Annotation: `readOnlyHint: true`

---

##### Tool: `doc_get_form_answer`

Fetches full answer details for one or more submissions. Each call can request up to 100 answers by their `answer_id` (obtained via `doc_get_form_statistic` with `req_type=2`).

**Request/Response:**

```typescript
interface DocGetFormAnswerRequest {
  repeated_id: string;                // Cycle ID
  answer_ids: number[];               // ≤ 100 per call. Values from FormSubmitUser.answer_id.
}

interface DocGetFormAnswerResponse extends WeComBaseResponse {
  answer: {
    answer_list: FormAnswer[];
  };
}

interface FormAnswer {
  answer_id: number;
  user_name?: string;                 // Absent for anonymous submissions
  userid?: string;                    // Internal member; absent for anonymous or external submissions
  tmp_external_userid?: string;       // External user temp ID; absent for anonymous or internal submissions
  ctime: number;                      // Created Unix timestamp
  mtime: number;                      // Last-modified Unix timestamp
  reply: { items: FormReplyItem[] };
  answer_status: FormAnswerStatus;
}

type FormAnswerStatus =
  | 1      // 正常 (normal)
  | 3;     // 统计者移除或删除 (removed by form admin, or deleted)

// Per-question answer — the populated field depends on the question's reply_type.
// `question_id` always set; exactly ONE of the *_reply fields is populated per item.
interface FormReplyItem {
  question_id: number;
  // String reply — reply_type 1 (text) / 11 (date) / 14 (time) / 16 (temperature)
  // / 17 (signature) / 5 (location rendered as address string)
  text_reply?: string;

  // Option-key array — reply_type 2 (radio) / 3 (checkbox) / 15 (dropdown)
  option_reply?: number[];
  // "Other" option free-text — paired with option_reply for the special "其他" option
  option_extend_reply?: FormOptionExtendReply[];

  // File/image answers — reply_type 9 (image) / 10 (file)
  file_extend_reply?: FormFileExtendReply[];

  // Department picker — reply_type 18
  department_reply?: { list: Array<{ department_id: number }> };

  // Member picker — reply_type 19
  member_reply?: { list: Array<{ userid: string }> };

  // Duration picker — reply_type 22
  duration_reply?: FormDurationReply;
}

interface FormOptionExtendReply {
  option_reply: number;               // Option key of the "其他" option
  extend_text: string;                // Free-text content
}

interface FormFileExtendReply {
  name: string;                       // Uploaded file display name
  fileid: string;                     // File ID (media-ID style)
}

interface FormDurationReply {
  begin_time: number;                 // Unix timestamp
  end_time: number;                   // Unix timestamp
  time_scale: 0 | 1 | 2;              // 0 unspecified, 1 = by day, 2 = by hour
  day_range: number;                  // Hours-per-day. Populated when time_scale=2.
  days?: number;                      // Duration in days; populated when time_scale=1
  hours?: number;                     // Duration in hours; populated when time_scale=2
}
```

**Reply-field mapping** (question reply_type → populated FormReplyItem field):

| reply_type | Question kind | Populated field |
|------------|---------------|-----------------|
| 1 | Text | `text_reply` |
| 2 | Single-select | `option_reply` (+ `option_extend_reply` for "其他") |
| 3 | Multi-select | `option_reply` (+ `option_extend_reply` for "其他") |
| 5 | Location | `text_reply` (rendered address) |
| 9 | Image | `file_extend_reply` |
| 10 | File | `file_extend_reply` |
| 11 | Date | `text_reply` |
| 14 | Time | `text_reply` |
| 15 | Dropdown | `option_reply` |
| 16 | Temperature | `text_reply` (includes unit, e.g. "73℃") |
| 17 | Signature | `text_reply` (rendered signature reference) |
| 18 | Department | `department_reply` |
| 19 | Member | `member_reply` |
| 22 | Duration | `duration_reply` |

**Anonymous identification**: for anonymous submissions, `userid` / `tmp_external_userid` / `user_name` are all absent from the `FormAnswer`. Only `answer_id`, `ctime`, `mtime`, `reply`, and `answer_status` are present.

**`answer_status = 3`**: a removed/deleted answer. Its `reply.items` may be empty or contain stale data — callers should skip or flag these entries rather than process them as live answers.

**Required preflight chain:**
1. `doc_get_form_info` → retrieve `question_id` list + `reply_type` per question (to know which `*_reply` field to read per item)
2. `doc_get_form_statistic` (`req_type=2`) → retrieve `answer_id` list for the target time window / cycle
3. `doc_get_form_answer` with the collected `answer_ids` → retrieve the per-answer content

`answer_id` values are NOT derivable from form_info alone — they come from `get_form_statistic`. Tool descriptions should reference this chain so the LLM doesn't guess IDs.

**Implementation Checklist:**
- Batch: `BATCH_LIMITS.getFormAnswer = 100`; `chunkBatch` available
- Preflight chain: `doc_get_form_info` → `doc_get_form_statistic` (req_type=2) → `doc_get_form_answer`
- Response `FormAnswer`: omits identity fields for anonymous submissions
- `reply.items[]`: exactly ONE `*_reply` field populated per item, based on question's `reply_type` (caller knows from get_form_info)
- Skip/flag entries with `answer_status=3` (removed/deleted)
- Annotation: `readOnlyHint: true`

#### Permission Tools (4)

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `doc_get_permission` | `doc_get_auth` | Get document access rule, security settings, member list, department ACLs | `readOnlyHint` |
| `doc_set_join_rule` | `mod_doc_join_rule` | Set document access/join rules (internal/external) | — |
| `doc_set_member` | `mod_doc_member` | Add/modify document member permissions | — |
| `doc_set_security` | `mod_doc_safty_setting` | Set document security settings (readonly copy, etc.) | — |

Note: WeCom API uses `safty` (not `safety`) in the endpoint path. Code must match this spelling.

---

##### Shared Doc Permission Types

These types differ from Drive's permission shapes (distinct auth enums, flatter structure).

```typescript
// Auth levels used throughout the Doc permission subsystem.
// Distinct from Drive's file_acl_add (which accepts only 1) and space_acl_add (1 | 7).
type DocAuth =
  | 1      // 只读 (read only)
  | 2      // 读写 (read-write)
  | 7;     // 管理员 (admin; applies to document member list)

// Corp-level access levels — narrower than DocAuth (no admin; only read/read-write)
type DocCorpAuth =
  | 1      // 只读
  | 2;     // 读写

// Document access rule
interface DocAccessRule {
  enable_corp_internal: boolean;                    // Allow in-corp members to view
  corp_internal_auth: DocCorpAuth;                  // Permission granted to in-corp viewers
  enable_corp_external: boolean;                    // Allow external members to view
  corp_external_auth: DocCorpAuth;
  corp_internal_approve_only_by_admin: boolean;     // In-corp requires admin approval.
                                                    // Constraint: forced true when enable_corp_internal=false
  corp_external_approve_only_by_admin: boolean;     // External requires admin approval.
                                                    // Constraint: forced true when BOTH enable_corp_external=false AND ban_share_external=false
  ban_share_external: boolean;                      // Prohibit sharing to external users
}

// Document watermark config (embedded in secure_setting on the Doc side, unlike Drive which has it at the top level)
interface DocWatermark {
  margin_type: 1 | 2;                               // 1 = 稀疏 (sparse), 2 = 紧密 (dense)
  show_visitor_name: boolean;                       // Overlay visitor's display name
  show_text: boolean;                               // Display the custom text component
  text: string;                                     // Custom watermark text (may be empty)
}

// Document security settings — combines watermark + copy/comment flags
interface DocSecureSetting {
  enable_readonly_copy: boolean;                    // Allow read-only members to export/copy/print
  enable_readonly_comment: boolean;                 // Allow read-only members to comment
  watermark: DocWatermark;
}

// Single entry in doc_member_list (notification scope + permission list).
// `type` is currently fixed at 1 (member only). Either `userid` OR `tmp_external_userid` is populated.
interface DocMemberEntry {
  type: 1;                                          // Only members (not departments) appear here
  userid?: string;                                  // In-corp member's userid
  tmp_external_userid?: string;                     // External user's temp ID (unique per document)
  auth: DocAuth;                                    // 1 | 2 | 7
}

// Single entry in co_auth_list (department-level ACL).
// `type` is currently fixed at 2 (department only).
interface DocDeptAuthEntry {
  type: 2;                                          // Only departments
  departmentid: number;                             // uint64 range
  auth: DocCorpAuth;                                // 1 | 2 (no admin at department level)
}
```

---

##### Tool: `doc_get_permission`

Returns a document's full access rule, security settings, member/notification list, and department-level ACLs. **Only works for documents created by the calling app.**

**Request/Response:**

```typescript
interface DocGetPermissionRequest {
  docid: string;                      // Applies to 文档/表格/智能表格 (doc_type 3/4/10). Does NOT accept formid.
}

interface DocGetPermissionResponse extends WeComBaseResponse {
  access_rule: DocAccessRule;
  secure_setting: DocSecureSetting;
  doc_member_list: DocMemberEntry[];  // Notification scope + member permissions
                                      // Entries may reference either in-corp (userid) or external (tmp_external_userid) users
  co_auth_list: DocDeptAuthEntry[];   // Department ACL — departments with direct view access
}
```

**Key shape differences vs Drive's `drive_get_file_permission` response:**

| Aspect | Drive (`get_file_permission`) | Doc (`doc_get_auth`) |
|--------|-------------------------------|----------------------|
| Access-rule key | `share_range` | `access_rule` |
| `corp_internal_auth` values | 1 \| 4 \| 255 (download / preview-Pro / no-perm) | 1 \| 2 (readonly / read-write) |
| Watermark location | Top-level `watermark` field | Nested inside `secure_setting` |
| Member list key | `file_member_list` / `member_list` | `doc_member_list` |
| Member list supports external users | No (only userid/departmentid) | Yes (`tmp_external_userid` branch) |
| Department list key | — (part of file_member_list) | `co_auth_list` (separate) |
| Inherited permissions | `inherit_father_auth` present | No inheritance field — docs have direct permissions only |

**Access-rule constraints** (from WeCom docs):
- If `enable_corp_internal = false`, then `corp_internal_approve_only_by_admin` must be `true`
- If BOTH `enable_corp_external = false` AND `ban_share_external = false`, then `corp_external_approve_only_by_admin` must be `true`

**Note on `tmp_external_userid`**: same concept as in SmartSheet's `CellUserValue` — per-document temporary IDs that can be converted to real `external_userid` via WeCom's conversion API.

**Implementation Checklist:**
- Input: `docid: z.string()` — formid NOT accepted (only for doc/sheet/smartsheet)
- Only app-own documents readable
- Response: Doc-side permission shape (distinct from Drive's FilePermissionResponse)
- `doc_member_list` vs `file_member_list`: READ uses `doc_member_list`; WRITE uses `file_member_list` (see doc_set_member)
- Annotation: `readOnlyHint: true`

---

##### Tool: `doc_set_join_rule`

Updates a document's access rule (corp-internal / external visibility, admin-approval gates, external-share ban) and optionally its department ACL list. **Only operates on documents created by the calling app.** All fields use PATCH semantics — omitted fields retain their prior values.

**Request/Response:**

```typescript
interface DocSetJoinRuleRequest {
  docid: string;

  // Access-rule fields — all OPTIONAL. Each, when present, overwrites the prior value.
  enable_corp_internal?: boolean;
  corp_internal_auth?: DocCorpAuth;
  enable_corp_external?: boolean;
  corp_external_auth?: DocCorpAuth;
  corp_internal_approve_only_by_admin?: boolean;
  corp_external_approve_only_by_admin?: boolean;
  ban_share_external?: boolean;

  // Department ACL replacement — gated behind update_co_auth_list
  update_co_auth_list?: boolean;      // true = apply co_auth_list below as the NEW full list
                                      // false/omitted = leave department ACL untouched
  co_auth_list?: DocDeptAuthEntry[];  // Used only when update_co_auth_list=true.
                                      // Empty array clears the ACL entirely.
}

// Response is plain WeComBaseResponse
```

**Field-level coupling constraints** (same as read response semantics):
- If `enable_corp_internal = false`, then `corp_internal_approve_only_by_admin` must be `true`
- If BOTH `enable_corp_external = false` AND `ban_share_external = false`, then `corp_external_approve_only_by_admin` must be `true`

**Admin precondition**: before setting `corp_internal_approve_only_by_admin = true` or `corp_external_approve_only_by_admin = true`, the document MUST already have at least one admin (auth=7 entry in `doc_member_list`). If not, the request fails — first grant admin via `doc_set_member`, then set the approval flag.

**PATCH semantics summary:**
- Omit `enable_corp_internal` → internal-access toggle unchanged
- Include with a value → overwrites
- Omit `update_co_auth_list` → department ACL unchanged regardless of `co_auth_list` presence
- `update_co_auth_list: true` + `co_auth_list: []` → clears all department ACL entries
- `update_co_auth_list: true` + `co_auth_list: [...]` → replaces the entire department ACL with the given list

**Implementation Checklist:**
- Input: all access_rule fields optional (PATCH semantics)
- Coupling refinement: `enable_corp_internal=false` ⇒ `corp_internal_approve_only_by_admin=true`; `enable_corp_external=false && ban_share_external=false` ⇒ `corp_external_approve_only_by_admin=true`
- Admin precondition: `approve_only_by_admin=true` requires at least one admin (preflight via `doc_get_permission` or `doc_set_member` first)
- `update_co_auth_list` flag controls whether `co_auth_list` is applied (empty list clears, non-empty replaces)
- Only app-own documents modifiable
- Annotation: none (write)

---

---

##### Tool: `doc_set_member`

Adds, updates, or removes individual members on a document's access list. Batch-capable — up to 100 entries per list per call. **Only operates on documents created by the calling app.** Department-level ACL is NOT managed here — use `doc_set_join_rule`'s `co_auth_list` for departments.

**Request/Response:**

```typescript
interface DocSetMemberRequest {
  docid: string;
  update_file_member_list?: DocMemberUpdateEntry[]; // Upsert (add OR change auth). ≤ 100 entries.
  del_file_member_list?: DocMemberDeleteEntry[];    // Remove. ≤ 100 entries.
}

// Upsert entry — requires auth
interface DocMemberUpdateEntry {
  type: 1;                            // Only users (departments go through co_auth_list)
  auth: DocAuth;                      // 1 = readonly, 2 = read-write, 7 = admin
  userid?: string;                    // For in-corp members
  tmp_external_userid?: string;       // For external users (XOR with userid)
}

// Delete entry — no auth
interface DocMemberDeleteEntry {
  type: 1;
  userid?: string;
  tmp_external_userid?: string;
}

// Response is plain WeComBaseResponse
```

**Naming-convention note**: WeCom uses `file_member_list` (with `file_` prefix) for write requests and `doc_member_list` for read responses. They refer to the same underlying member list.

**Upsert semantics** (`update_file_member_list`):
- If the member is not currently on the list → add with the specified auth
- If the member is already on the list → update auth to the specified value
- No partial updates — must always specify `auth`

**Identity disambiguation**: within each entry, exactly ONE of `userid` / `tmp_external_userid` must be populated. Combining both or neither is invalid.

**Common use case**: setting `corp_*_approve_only_by_admin = true` via `doc_set_join_rule` requires the document to have at least one admin member first. Use this endpoint with `auth: 7` to grant the admin role before flipping that switch.

**Implementation Checklist:**
- Batch: `BATCH_LIMITS.docMemberUpdate = 100` each for add and del lists
- Per-entry XOR: `xorRefinement(['userid', 'tmp_external_userid'])`
- `auth: z.enum([1, 2, 7])` on update entries; del entries omit auth
- Field name asymmetry: WRITE uses `file_member_list`; READ (doc_get_permission) uses `doc_member_list`
- Only app-own documents modifiable
- Annotation: none (write)

---

---

##### Tool: `doc_set_security`

Updates a document's security settings: watermark configuration and the read-only-copy toggle. **Endpoint path uses `safty` (not `safety`)** — a WeCom spelling quirk that must be preserved in code. **Only operates on documents created by the calling app.** PATCH semantics — all fields optional, "有值则覆盖".

**Request/Response:**

```typescript
interface DocSetSecurityRequest {
  docid: string;
  enable_readonly_copy?: boolean;     // Allow read-only members to export/copy/download. Omit to keep prior value.
  watermark?: Partial<DocWatermark>;  // All watermark sub-fields optional — individually overwritable
}

// Response is plain WeComBaseResponse
```

**Watermark PATCH semantics**: each nested watermark field is independently patchable. Sending `watermark: { text: "NEW" }` updates only the text and leaves `margin_type`, `show_visitor_name`, `show_text` unchanged.

**Readonly-comment asymmetry**: `DocSecureSetting.enable_readonly_comment` is visible in `doc_get_permission` responses but is NOT writable via this endpoint. WeCom exposes it only through the admin UI ("权限设置"). API-created documents default to **disallowing** readonly members from commenting — admins must enable it manually in the web UI.

**Read/write parity summary for doc security fields:**

| Field | `doc_get_permission` (read) | `doc_set_security` (write) |
|-------|-----------------------------|----------------------------|
| `enable_readonly_copy` | ✓ | ✓ |
| `enable_readonly_comment` | ✓ | **UI-only** |
| `watermark.margin_type` | ✓ | ✓ |
| `watermark.show_visitor_name` | ✓ | ✓ |
| `watermark.show_text` | ✓ | ✓ |
| `watermark.text` | ✓ | ✓ |

**Implementation Checklist:**
- Input: PATCH semantics — `Partial<DocWatermark>` for nested watermark patching
- Endpoint path: `mod_doc_safty_setting` (WeCom typo — `safty` not `safety`; DO NOT auto-correct in code)
- `enable_readonly_comment` writable? NO — UI-only; silently ignore if caller tries
- Only app-own documents modifiable
- Annotation: none (write)

---

#### Image Upload Tool (1)

| Tool Name | Endpoint | Description | Annotations |
|-----------|----------|-------------|-------------|
| `doc_upload_image` | `image_upload` | Upload image for embedding in documents | — |

---

##### Tool: `doc_upload_image`

Uploads an image to a document, returning the URL that can be passed to `doc_edit_content`'s `InsertImage.image_id` for embedding.

**Request/Response:**

```typescript
interface DocUploadImageRequest {
  docid: string;                      // Target document
  base64_content: string;             // Base64-encoded image bytes (WITHOUT "data:image/...;base64," prefix)
}

interface DocUploadImageResponse extends WeComBaseResponse {
  url: string;                        // Image URL — use as InsertImage.image_id in doc_edit_content
  height: number;                     // Image height in pixels
  width: number;                      // Image width in pixels
  size: number;                       // Image size in bytes
}
```

**Doc-inconsistency note**: WeCom's parameter table labels `height` / `width` / `size` as type `string`, but the JSON example shows them as integers (e.g., `234`, `81259`). Treat them as `number` — the example is authoritative.

**Base64 format**: raw base64 only, NOT a data URI. The `base64_content` value must be the bytes' base64 encoding with no `data:image/png;base64,` prefix (same rule as `drive_upload_file`).

**Embedding workflow:**
1. `doc_upload_image` → receive `url`, `width`, `height`
2. `doc_get_content` → find insertion point's `index`
3. `doc_edit_content` with `InsertImage { image_id: <url>, location: { index }, width, height }` → embed

**Implementation Checklist:**
- Endpoint: `image_upload` (NOT `upload_doc_image`)
- Input: `base64_content` raw base64 (no data-URI prefix)
- Response fields: `height`/`width`/`size` typed as `number` despite WeCom doc labeling as `string`
- Embedding chain: returned `url` → `doc_edit_content.InsertImage.image_id`
- Annotation: none (write)

---

## §5 Testing Strategy

### Test Split

| Directory | Scope | Default Run |
|-----------|-------|-------------|
| `tests/unit/` | Schema validation, fetch-mocked tests, pure logic | Yes (`bun test tests/unit`) |
| `tests/integration/` | Real WeCom API calls, lifecycle tests | No (`bun test tests/integration`) |

### Scripts (package.json)

```json
{
  "test": "bun test tests/unit",
  "test:integration": "bun test tests/integration",
  "test:all": "bun test",
  "typecheck": "tsc --noEmit"
}
```

### Environment Variables for Integration Tests

```
WECOM_CORP_ID=...                      # Required
WECOM_CORP_SECRET=...                  # Self-built app with drive+approval+contact+doc permissions
WECOM_ADMIN_USERID=...                 # Admin user for space creation
TEST_USERID=...                        # Developer userid for approval self-loop
TEST_DEPARTMENT_ID=1                   # Root department (safe default)
TEST_APPROVAL_TEMPLATE_ID=...          # Pre-created [MCP-TEST] template in WeCom admin
```

### Integration Test Patterns per Module

| Module | Pattern | Lifecycle |
|--------|---------|-----------|
| Contact | Read-only queries | `list_departments(root)` → `get_user(TEST_USERID)` |
| Approval | Self-closing loop | `get_template` → `apply_event(creator=TEST_USERID)` → approve → `get_detail` |
| Drive | Full lifecycle | `space_create` → file ops → `space_dismiss` in `afterAll` |
| Documents | Doc + SmartSheet lifecycle | `doc_create` → smartsheet CRUD → `doc_delete` in `afterAll` |

### Shared Test Setup (`tests/integration/setup.ts`)

- Creates `tokenManager` from `.env`
- Exports `createTestClient(baseUrl)` for each module
- Exports `callTool(server, toolName, args)` helper for MCP-layer testing
- Exports test constants: `ADMIN_USERID`, `TEST_USERID`, `TEST_DEPARTMENT_ID`, etc.

### §5.1 Acceptance Criteria Matrix

Every tool MUST have tests covering the following scenarios. The "unit" column is the bar for unit-only verification; "integration" is the bar for live WeCom validation. The goal: if all listed cases pass, the tool is considered implementation-complete.

**Universal cases (apply to ALL 79 tools):**

| # | Scenario | Layer | How to test |
|---|----------|-------|-------------|
| U1 | Valid input → handler returns MCP success shape `{ content: [{ type: "text", text: ... }] }` | unit | Mock `ApiClient` with stub response; assert output shape |
| U2 | Input missing required field → zod rejects before HTTP call | unit | Call handler with incomplete args; assert `isError: true` from zod error |
| U3 | Input violates field-level constraint (length / enum / range) → zod rejects | unit | Feed boundary-violating value; assert rejection |
| U4 | WeCom returns `errcode !== 0` → handler returns `{ isError: true, content: [...] }` with errmsg | unit | Mock fetch to return error JSON; assert MCP error shape |
| U5 | Token expired (40014/42001) → `ApiClient` retries once after `tokenManager.invalidate()` | unit | Stub fetch: 1st call returns 40014, 2nd call returns success; assert single retry |
| U6 | Catalogued error code → MCP output includes catalog `message` + `suggestion` | unit | Use an errcode known in `WECOM_ERROR_CATALOG`; assert enhanced text |
| U7 | Unknown error code → MCP output falls back to raw `errmsg` | unit | Use a fictional errcode; assert graceful fallback |

**Tool-category cases (apply to tools matching the category):**

| Category | Additional cases |
|----------|------------------|
| **Tools with XOR ID** (`doc_rename` / `doc_delete` / `doc_share`) | X1: both docid and formid set → rejected; X2: neither set → rejected; X3: only docid → accepted; X4: only formid → accepted |
| **Tools with auth-subset** (`drive_add_space_acl` / `drive_add_file_acl` / `drive_update_file_setting` / `doc_set_member`) | A1: disallowed auth value → rejected; A2: allowed auth values → accepted; A3: auth outside enum type → rejected at zod level |
| **Tools with batch** (`doc_smartsheet_*_records` / `doc_set_member` / `doc_get_form_answer` / `doc_edit_content` / `doc_edit_sheet` / etc.) | B1: input at batch limit → single API call; B2: input ABOVE batch limit → handler chunks correctly (assert N/size API calls); B3: empty array → rejected (or handled per tool) |
| **Tools with Contact privacy** (`contact_get_user` / `contact_list_users`) | P1: WeCom returns all 13 privacy fields → handler strips ALL of them; P2: assert exact absence of each `USER_PRIVACY_FIELDS` key in output |
| **Tools with preflight deps** (`approval_apply_event` / `doc_edit_content` / `doc_edit_sheet` / `doc_smartsheet_add_records` / `doc_get_form_answer`) | F1: description/annotations mention the preflight tool name; F2: integration test invokes preflight first (no fabricated IDs) |
| **Tools with conditional fields** (`doc_modify_form` / `doc_smartsheet_update_content_priv` / `doc_set_join_rule`) | C1: condition-mismatched combinations rejected (e.g., `oper=2` with `fill_out_auth=4`); C2: satisfying combinations accepted |
| **Tools with time-alignment** (`approval_apply_event` Attendance halfday / `doc_get_form_statistic`) | T1: misaligned timestamp rejected OR corrected via `alignToDayStart`/`alignToHalfDay`; T2: aligned timestamp accepted |
| **Tools with pagination** (`doc_smartsheet_get_views` / `get_records` / `get_field_groups` / `approval_list_instances` / `doc_get_form_statistic`) | G1: first page returns cursor/next; G2: follow-up call with cursor/offset returns next page; G3: exhausted state returns `has_more:false` (or missing next_cursor) |
| **Tools with destructive ops** (all `*_delete_*` / `drive_*_dismiss` / `drive_delete_file_acl` / etc.) | D1: tool registered with `destructiveHint: true`; D2: integration test creates-then-deletes within same suite |
| **Tools with forward-compat** (`CellValue` / `ControlValue` / `FormReplyType` consumers) | E1: response with unknown enum variant → parse succeeds with passthrough shape; E2: unknown variant surfaces in MCP output (not silently dropped) |

### §5.2 Test Fixture Layout

Integration tests create real WeCom state; unit tests use fixture JSON captured from live responses. Fixtures live under `tests/fixtures/` organized by module:

```
tests/
  fixtures/
    contact/
      get_user.success.json           # Canonical user-detail response with ALL privacy fields populated
                                      #   (used to assert stripUserPrivacy removes them)
      list_users.success.json
      list_departments.success.json
      errors.json                     # Common Contact error responses (60011, 60111)
    approval/
      get_template.success.json       # Template with controls of all 18 types
      apply_event.success.json
      get_detail.success.json         # Includes sp_record + process_list + all ControlInstance variants
      errors.json                     # 301025/301055/301056/301057/301079/301086/301087/301088/301115
    drive/
      space_info.success.json
      file_list.success.json
      file_permission.success.json    # Full FilePermissionResponse with file_member_list + co_auth_list + watermark
      errors.json                     # 40203 / 640016
    doc/
      get_content.success.json        # Full DocNode tree with all 9 node types represented
      get_sheet_range_data.success.json
      get_records.success.json        # Records with CellValue covering all 10 variants
      get_form_answer.success.json    # Answers covering all 14 reply_type variants
      get_permission.success.json
      errors.json
  unit/
    util/
      pagination.test.ts
      batch.test.ts
      validators.test.ts
      privacy.test.ts
      http.test.ts
      time.test.ts
    errors.test.ts                    # formatMcpError + WECOM_ERROR_CATALOG
    modules/
      contact/<per-tool>.test.ts
      approval/<per-tool>.test.ts     # ControlValue discriminated-union tests
      drive/<per-tool>.test.ts
      doc/<per-tool>.test.ts
  integration/
    setup.ts                          # Shared fixtures: tokenManager, per-module clients, callTool helper
    modules/
      contact/<per-tool>.test.ts
      approval/
        template-lifecycle.test.ts    # create → update → get → delete
        apply-loop.test.ts            // get_template → apply → get_detail (self-approve)
        list-instances.test.ts
      drive/
        space-lifecycle.test.ts       // create space → file ops → dismiss
        file-lifecycle.test.ts
        permission-lifecycle.test.ts
      doc/
        doc-lifecycle.test.ts
        smartsheet-lifecycle.test.ts  // create smartsheet → add sheet/view/field/record → delete
        content-priv-lifecycle.test.ts
        form-lifecycle.test.ts
        permission-lifecycle.test.ts
```

**Fixture capture rule**: fixtures are captured from real WeCom responses (the FIRST time a test runs live), then committed to the repo. Subsequent unit tests replay them via mocked fetch. This ensures fixtures drift with real WeCom shape changes — periodic re-capture catches API evolution.

### §5.3 Mock Patterns

Unit tests inject a `fetchFn` that returns canned responses. Four recommended patterns:

```typescript
// Pattern 1 — single response (simplest)
const fetchMock = async () => Response.json({ errcode: 0, errmsg: "ok", spaceid: "SP123" });
const client = createApiClient(tokenManager, { baseUrl: DRIVE_BASE_URL }, fetchMock);

// Pattern 2 — URL-dispatched (covers multiple endpoints in one test)
const fetchMock = async (url: string, init?: RequestInit) => {
  if (url.includes("/space_create")) return Response.json(fixtures.spaceCreateSuccess);
  if (url.includes("/space_acl_add")) return Response.json(fixtures.aclAddSuccess);
  return Response.json({ errcode: -1, errmsg: "unmocked endpoint" });
};

// Pattern 3 — call-count-aware (for token-retry tests)
let calls = 0;
const fetchMock = async () => {
  calls++;
  return calls === 1
    ? Response.json({ errcode: 42001, errmsg: "token expired" })
    : Response.json({ errcode: 0, errmsg: "ok", /* success shape */ });
};
// Assert: calls === 2 (exactly one retry)

// Pattern 4 — error injection (for error-path tests)
const fetchMock = async () => Response.json({ errcode: 301055, errmsg: "no permission" });
// Assert MCP output surfaces catalog message + suggestion
```

**Helper**: `tests/unit/support/mock-fetch.ts` exports factories for each pattern to avoid boilerplate.

### §5.4 Integration Test Lifecycle

Every integration test file follows the "create → exercise → clean" pattern:

```typescript
import { describe, test, beforeAll, afterAll, expect } from "bun:test";
import { createTestTokenManager, ADMIN_USERID } from "../../setup";

describe("Drive space lifecycle", () => {
  const tm = createTestTokenManager();
  const client = createApiClient(tm, { baseUrl: DRIVE_BASE_URL });
  const spaceApi = createSpaceApi(client);
  let spaceid: string;

  beforeAll(async () => {
    const { spaceid: id } = await spaceApi.create({
      space_name: `[MCP-TEST] ${Date.now()}`,
      auth_info: [{ type: 1, userid: ADMIN_USERID, auth: 7 }],
    });
    spaceid = id;
  });

  afterAll(async () => {
    // Always dismiss — even on test failure. Use try/catch to not mask test errors.
    try { await spaceApi.dismiss({ spaceid }); } catch (e) { console.error("cleanup failed:", e); }
  });

  test("space_info returns the created space", async () => {
    const info = await spaceApi.info({ spaceid });
    expect(info.space_info.spaceid).toBe(spaceid);
  });

  // ... more tests sharing the same space
});
```

**Cleanup rules:**
- Every resource-creating suite has a matching `afterAll` cleanup
- Cleanup failures are logged but don't mask test failures (wrap in try/catch)
- Test names include `[MCP-TEST]` prefix to make orphan resources easy to find and GC in WeCom admin console
- Use `Date.now()` suffixes to avoid collisions when tests run in parallel or re-run after a prior failure left orphans

**Shared helpers (`tests/integration/setup.ts`):**

```typescript
// Lazy-construct token manager once per process
export function createTestTokenManager(): TokenManager;

// Per-module client factories
export function createContactClient(): ApiClient;
export function createApprovalClient(): ApiClient;
export function createDriveClient(): ApiClient;
export function createDocClient(): ApiClient;

// MCP-layer invocation — builds a test server and calls the registered tool by name
export async function callTool<T>(
  server: McpServer,
  toolName: string,
  args: Record<string, unknown>,
): Promise<T>;

// Test-data constants from .env
export const TEST_CONSTANTS: {
  ADMIN_USERID: string;
  TEST_USERID: string;
  TEST_DEPARTMENT_ID: number;
  TEST_APPROVAL_TEMPLATE_ID: string;
};
```

### §5.5 Assertion Patterns

Common assertions to avoid re-deriving per-test:

```typescript
// MCP success response
function assertMcpSuccess<T = unknown>(result: McpToolResult, predicate?: (data: T) => void) {
  expect(result.isError).toBeUndefined();
  expect(result.content[0].type).toBe("text");
  if (predicate) predicate(JSON.parse(result.content[0].text));
}

// MCP error response with optional errcode check
function assertMcpError(result: McpToolResult, expectedCode?: number) {
  expect(result.isError).toBe(true);
  if (expectedCode !== undefined) {
    expect(result.content[0].text).toContain(String(expectedCode));
  }
}

// Contact privacy stripping
function assertNoPrivacyFields(user: object) {
  for (const field of USER_PRIVACY_FIELDS) {
    expect(field in user).toBe(false);
  }
}

// zod rejection (for invalid inputs)
function assertZodRejection(handler: Handler, args: unknown, fieldName?: string) {
  const result = handler(args);
  assertMcpError(result);
  if (fieldName) expect(result.content[0].text).toContain(fieldName);
}
```

Ship these in `tests/unit/support/assertions.ts`.

### §5.6 Coverage Targets

| Metric | Target | Notes |
|--------|--------|-------|
| Unit-test line coverage | ≥ 80% | Bun's built-in coverage; excludes generated types |
| Each tool: at least 4 unit tests | enforced by review | U1-U4 from §5.1 minimum |
| Each tool with category cases | enforced by review | Add the applicable category cases |
| Integration test per module | Required | Lifecycle smoke test; need not cover every tool |
| Drive file/permission tools | At least one live E2E | These interact with real WeCom state |
| Approval `apply_event` | Self-loop live E2E | creator=approver=TEST_USERID to auto-approve |

---

## §6 Configuration and Deployment

### Environment Variables (Runtime)

| Variable | Required | Description |
|----------|----------|-------------|
| `WECOM_CORP_ID` | Yes | WeCom enterprise corporation ID |
| `WECOM_CORP_SECRET` | Yes | Self-built app secret (needs drive+approval+contact+doc permissions) |
| `WECOM_ADMIN_USERID` | No | Default admin user for Drive space creation auto-injection |

### MCP Client Configuration

Example for Claude Desktop / Cursor / any MCP-compatible client:

```json
{
  "mcpServers": {
    "wecom": {
      "command": "bunx",
      "args": ["wecom-mcp"],
      "env": {
        "WECOM_CORP_ID": "your_corp_id",
        "WECOM_CORP_SECRET": "your_corp_secret",
        "WECOM_ADMIN_USERID": "your_admin_userid"
      }
    }
  }
}
```

### Publishing

- npm package: `wecom-mcp`
- Binary entry: `src/index.ts` with Bun shebang (`#!/usr/bin/env bun`)
- Install & run: `bunx wecom-mcp` or `npx wecom-mcp` (requires Bun)
