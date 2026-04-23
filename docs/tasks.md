# wecom-mcp Implementation Tasks

> Generated from `docs/specs.md`. Each task is a discrete unit of work (~2-4 hours) that can be executed and verified independently.
>
> **Scope**: 75 tools across 4 modules (Contact 3 + Approval 6 + Drive 21 + Doc 45), plus foundation utilities, schemas, and tests.
>
> **Execution model**: Phases A→F are sequential (later phases depend on earlier). Within a phase, most tasks are parallelizable. Task ID format is `T-<letter>.<digit>` (letter = dependency phase, digit = sequence).
>
> **Verification**: every task ends with a concrete pass/fail check. A task is "done" only when its verification passes AND external code-reviewer reports no Critical/Important. Tests are written first (TDD per §5.1 Acceptance Criteria Matrix).

---

## Standard Task Workflow (applies to every task)

Every task follows this 6-step loop. Aligned with Global CLAUDE.md Phase 4 (dual convergence loop).

**Step 1 — RED: Write tests**
- Before any implementation code, write the test cases covering the task's `Verify` criteria + applicable §5.1 Acceptance Criteria (U1-U7 universal + category cases)
- Use fixtures from `tests/fixtures/<module>/` or the `mock-fetch` helper patterns (§5.3)
- Use `assertMcpSuccess / assertMcpError / assertNoPrivacyFields / assertZodRejection` helpers (§5.5)
- Run tests — they MUST fail (red). If they pass without any implementation, the tests are wrong.

**Step 2 — GREEN: Implement**
- Write the minimum code needed to make tests pass
- Wire schemas from `src/schemas/`, utilities from `src/util/`
- Follow §3 naming conventions (kebab-case files, PascalCase types, `<module>_` tool prefix)
- Every tool handler wrapped in `wrapToolHandler` (§2.6)
- Run tests after each change; on failure classify (impl bug / test wrong / spec ambiguity) and act accordingly. Use `superpowers:systematic-debugging` for non-trivial bugs.

**Step 3 — SIMPLIFY (incremental)**
- Run `code-simplifier` agent on the changed files (incremental scope)
- Accept genuine simplifications (dead code, redundant abstractions, duplicated logic)
- Reject over-engineering suggestions (premature patterns, speculative generality)
- Any real issue → return to Step 2 (GREEN); re-run tests

**Inner loop exit**: tests green AND simplifier reports no real issue. Proceed to Step 4.

**Step 4 — REVIEW**
- Dispatch `superpowers:code-reviewer` with: specs.md anchor content, BASE_SHA (pre-task commit), HEAD_SHA (current), test file paths, Task Kind (if declared).
- Reviewer classifies feedback into four levels:
  - **Critical** — security / data corruption / spec-violation / fake-green tests
  - **Important** — edge-case miss / resource leak / contract drift / concurrency hazard
  - **Nit** — naming / style / local readability
  - **Suggest** — improvement opportunity / refactor proposal

**Step 5 — FIX**
- Critical + Important: MUST fix; any fix returns to Step 2 (full inner loop re-run, not just this feedback item)
- Nit: optional, do NOT re-enter inner loop
- Suggest: record as a new task; do not handle in this iteration
- After Critical/Important fixes → re-dispatch reviewer (Step 4) until no Critical/Important remain.

**Outer loop exit**: reviewer returns no Critical/Important.

**Step 6 — FINALIZE**
- Final `code-simplifier` (whole-file/module scope, not incremental)
- Full test suite green one more time
- If spec ambiguity was discovered during execution → update `docs/specs.md`
- If a new convention was established → update `CLAUDE.md`
- Commit with format: `type(scope): summary (TASKID)`

**Task complete** = all 6 steps done + `Verify` passes + tests green + reviewer clean of Critical/Important.

**Trivial-task exception**: pure utility functions < 30 lines with no external dependencies may skip Step 4 REVIEW. Tool handlers, API functions, and any code touching external services MUST execute all 6 steps.

**Blocked-task handling**: if a task discovers spec ambiguity or missing info, STOP. Do NOT guess. Surface the gap, update `docs/specs.md`, then resume.

**Stop conditions (hard)**:
- Same test red for 3 consecutive iterations → BLOCKED; may indicate spec or architecture issue
- Same Critical reported by reviewer for 3 consecutive iterations → BLOCKED; feedback may be misunderstood
- Oscillation: same file pair modified in 3 consecutive commits (A→B→A) → BLOCKED; design conflict

---

## Status Tracking

Each task has a `Status` field using one of three values:

- `pending` — not yet started
- `in_progress` — actively being worked on (only ONE task per executor at a time)
- `completed` — all 6 workflow steps done, verify passed, reviewer clean

**Updating status**: when starting a task, change `Status: pending` → `Status: in_progress`. When finishing, change to `Status: completed`. Do not skip statuses. Status updates happen inline in this file.

**Progress indicator in task header**: `[ ]` pending, `[~]` in_progress, `[x]` completed.

**Task ID format**: `T-<letter>.<digit>` — letter = dependency phase (A/B/C/...), digit = sequence within phase from 1. Letter carries execution order only, NOT change semantics. Change semantics go in the optional `Kind` field.

**Kind (optional)**: declare `Kind: audit | refactor | bugfix | feature` for tasks where it clarifies the review strategy. For this initial greenfield build, all implementation tasks default to `feature` (may omit Kind). Explicit Kind becomes important in follow-up work.

**Completed-task immutability**:
- A `completed` task's Status must NEVER revert to `in_progress`
- Its Kind and Verify field must NEVER be modified
- If a completed task's output is found deficient, the correct remediation is a **new superseding task** (with `Supersedes: T-X.n` field), NOT reopening the original
- See Global CLAUDE.md §"完成后发现问题的处置" for the dispatch decision table

---

## Legend

Required fields:

- **Status**: pending / in_progress / completed
- **Spec anchors**: §-references that define the contract
- **Verify**: concrete check that proves completion

Optional fields:

- **Subject** (in heading): imperative summary ("Add X", "Refactor Y")
- **Kind**: audit / refactor / bugfix / feature
- **Files**: paths to create / modify
- **Change**: what the task does
- **Blocks**: task IDs this task blocks downstream
- **Blocked-by**: task IDs this task depends on; Ralph uses to filter pickable pending tasks
- **Supersedes**: task ID this task replaces/completes (used when a completed task is found deficient — see Completed-task immutability above)

---

## Phase A — Foundation (no module dependencies; parallelizable within phase)

Foundational utilities, schemas, error catalog, test infrastructure. Must complete before any module work.

### T-A.1 — [x] Parameterize ApiClient with baseUrl and add get() method

- **Status**: completed
- **Files**: `src/api/client.ts`
- **Spec anchors**: §2.5
- **Change**: `createApiClient(tokenManager, options: { baseUrl }, fetchFn?)` — remove hardcoded `BASE_URL`. Add `get<T>(endpoint, params?)` method that builds query string via `buildQueryString` (added in T-A.6).
- **Blocks**: all Drive / Contact / Approval / Doc tasks depend on this
- **Verify**: `bun run typecheck` passes; existing Drive tests still pass against the parameterized client (temporarily wire with `DRIVE_BASE_URL` constant)

### T-A.2 — [x] Add 4 module base URL constants

- **Status**: completed
- **Files**: `src/api/client.ts` (export `CONTACT_BASE_URL / APPROVAL_BASE_URL / DRIVE_BASE_URL / DOC_BASE_URL`)
- **Spec anchors**: §2.5
- **Change**: export 4 string constants with the WeCom endpoints
- **Blocks**: T-A.1 consumes; all module `register.ts` will import from here
- **Verify**: constants exported and importable; values match §2.5 table exactly

### T-A.3 — [x] Extend errors.ts with WECOM_ERROR_CATALOG + enhanced formatMcpError

- **Status**: completed
- **Files**: `src/errors.ts`
- **Spec anchors**: §2.8.7
- **Change**: add `WECOM_ERROR_CATALOG` map (20+ entries from §2.8.7), add `WeComErrorInfo` interface, update `formatMcpError` to lookup catalog and emit `"<errmsg> (errcode=<N>): <message>. Suggestion: <hint>"` format when found
- **Verify**: unit test `tests/unit/errors.test.ts` asserts enhanced message for a catalogued code, raw fallback for unknown code

### T-A.4 — [x] Create src/util/pagination.ts

- **Status**: completed
- **Files**: `src/util/pagination.ts`, `tests/unit/util/pagination.test.ts`
- **Spec anchors**: §2.8.1
- **Change**: export `OffsetPage<T>`, `CursorPage<T>`, `paginateAll`, `paginateAllCursor`
- **Verify**: unit tests cover (a) single-page exhaustion, (b) multi-page iteration, (c) cursor/next drift

### T-A.5 — [x] Create src/util/batch.ts

- **Status**: completed
- **Files**: `src/util/batch.ts`, `tests/unit/util/batch.test.ts`
- **Spec anchors**: §2.8.2
- **Change**: export `chunkBatch` + `BATCH_LIMITS` constant map
- **Verify**: unit tests cover (a) input at limit → 1 chunk, (b) input > limit → N chunks, (c) empty input → empty array

### T-A.6 — [x] Create src/util/http.ts (buildQueryString)

- **Status**: completed
- **Files**: `src/util/http.ts`, `tests/unit/util/http.test.ts`
- **Spec anchors**: §2.8.5
- **Change**: export `buildQueryString(params)` — URL-encodes keys/values, skips null/undefined, stringifies numbers
- **Blocks**: T-A.1's `ApiClient.get()` implementation
- **Verify**: test covers `{ id: 1, name: "张三", skip: null }` → `"id=1&name=%E5%BC%A0%E4%B8%89"`

### T-A.7 — [x] Create src/util/validators.ts

- **Status**: completed
- **Files**: `src/util/validators.ts`, `tests/unit/util/validators.test.ts`
- **Spec anchors**: §2.8.3, §2.7 (conditional refinements)
- **Change**: export `xorRefinement`, `validateAuthValue`, `conditionalEnumRefinement`, `exclusiveFieldsRefinement`, `deprecatedFieldsWarning` + the 6 auth-matrix constants (`AUTH_ALLOWED_SPACE_CREATE` etc.)
- **Verify**: zod refinement tests with valid/invalid input pairs for each helper

### T-A.8 — [x] Create src/util/privacy.ts

- **Status**: completed
- **Files**: `src/util/privacy.ts`, `tests/unit/util/privacy.test.ts`
- **Spec anchors**: §2.8.4
- **Change**: export `USER_PRIVACY_FIELDS` (13 strings), `stripUserPrivacy`, `stripUserListPrivacy`
- **Verify**: test feeds a user object with all 13 fields → asserts all absent in output

### T-A.9 — [x] Create src/util/time.ts

- **Status**: completed
- **Files**: `src/util/time.ts`, `tests/unit/util/time.test.ts`
- **Spec anchors**: §2.8.6
- **Change**: export `toUnixSeconds`, `toUnixMillisString`, `alignToDayStart`, `alignToDayEnd`, `alignToHalfDay` (default tz `Asia/Shanghai`)
- **Verify**: `alignToDayStart(2024-01-15T14:30:00+08:00)` returns unix seconds of `2024-01-15T00:00:00+08:00`

### T-A.10 — [x] Create src/schemas/common.ts

- **Status**: completed
- **Files**: `src/schemas/common.ts`
- **Spec anchors**: §2.9
- **Change**: export `WeComBaseResponseSchema`, `LangTextSchema`, `PaginationInputSchema`, `XorDocidFormidSchema`, `UserOrTmpExternalUseridSchema` + inferred TypeScript types via dual-export pattern
- **Verify**: `bun run typecheck`; import test from Approval task proves the types are consumable

### T-A.11 — [x] Create src/schemas/auth.ts

- **Status**: completed
- **Files**: `src/schemas/auth.ts`
- **Spec anchors**: §2.9, §4.3 Drive, §4.4 Doc permission
- **Change**: export `AuthInfoSchema`, `SpaceAclDelEntrySchema`, `FileAclEntrySchema`, `FileAclDelEntrySchema`, `DocAuthSchema`, `DocCorpAuthSchema`, `DocMemberEntrySchema`, `DocDeptAuthEntrySchema`
- **Verify**: parse test with sample JSON from spec for each schema

### T-A.12 — [x] Test infrastructure setup (scripts + directories)

- **Status**: completed
- **Files**: `package.json` (scripts), `tests/unit/`, `tests/integration/`, `tests/fixtures/`
- **Spec anchors**: §5 scripts block, §5.2 fixture layout
- **Change**: update `package.json` scripts to `test / test:integration / test:all`; create empty directory structure per §5.2
- **Verify**: `bun run test` runs zero tests without error; `bun run test:integration` runs zero tests without error

### T-A.13 — [x] Create tests/unit/support/assertions.ts

- **Status**: completed
- **Files**: `tests/unit/support/assertions.ts`
- **Spec anchors**: §5.5
- **Change**: export `assertMcpSuccess`, `assertMcpError`, `assertNoPrivacyFields`, `assertZodRejection` per §5.5 signatures
- **Verify**: import in a smoke test that exercises each helper with expected/unexpected inputs

### T-A.14 — [x] Create tests/unit/support/mock-fetch.ts

- **Status**: completed
- **Files**: `tests/unit/support/mock-fetch.ts`
- **Spec anchors**: §5.3
- **Change**: export 4 factory functions implementing Mock Patterns 1-4
- **Verify**: unit test that uses each factory and asserts expected fetch behavior

### T-A.15 — [x] Create tests/integration/setup.ts

- **Status**: completed
- **Files**: `tests/integration/setup.ts`
- **Spec anchors**: §5.4
- **Change**: export `createTestTokenManager`, per-module `createXxxClient`, `callTool` helper, `TEST_CONSTANTS` from `.env`. Add `.env.example` entries for all 6 test env vars
- **Verify**: a smoke integration test imports from setup and calls `createTestTokenManager()` without error

### T-A.16 — [x] Explicit one-shot token retry in ApiClient

- **Status**: completed
- **Files**: `src/api/client.ts`, `tests/unit/api/client.test.ts`
- **Spec anchors**: §2.5
- **Change**: make `withRetry` non-recursive via an explicit one-shot flag; if the retried call also returns 40014/42001, `WeComApiError` propagates without further retry. Add inline comment documenting the contract.
- **Verify**: new unit test — sequence of `[42001, 42001, 42001]` causes exactly 2 fetch calls and the second 42001 propagates as `WeComApiError`

### T-A.17 — [x] paginateAll throws on malformed has_more

- **Status**: completed
- **Files**: `src/util/pagination.ts`, `tests/unit/util/pagination.test.ts`
- **Spec anchors**: §2.8.1
- **Change**: replace silent truncation with `throw new Error("pagination: has_more=true but next/next_cursor missing")` when `has_more:true` paired with missing `next` (offset) or `next_cursor` (cursor).
- **Verify**: existing "safety-stop" test (lines 40-48) rewritten to expect `rejects.toThrow`; add symmetric cursor-variant case

### T-A.18 — [x] xorRefinement + exclusiveFieldsRefinement treat null as provided

- **Status**: completed
- **Files**: `src/util/validators.ts`, `tests/unit/util/validators.test.ts`, `tests/unit/schemas/common.test.ts`
- **Spec anchors**: §2.8.3
- **Change**: adjust both refinements so `null` counts as "field provided" (remove `!== null` permissive check; keep only `!== undefined`).
- **Verify**: new tests — `{ docid: "d", formid: null }` rejected by `XorDocidFormidSchema`; `{ a: 1, b: null }` rejected by a test schema using `exclusiveFieldsRefinement(["b"])`; existing `{}` still rejected by xor

### T-A.19 — [x] errors.ts add -1 catalog entry

- **Status**: completed
- **Files**: `src/errors.ts`, `tests/unit/errors.test.ts`
- **Spec anchors**: §2.8.7
- **Change**: add `[-1]: { message: "Unknown WeCom internal error", suggestion: "Transient — retry once. If persistent, report the full errmsg to WeCom support" }` to `WECOM_ERROR_CATALOG`.
- **Verify**: new unit test — `formatMcpError(new WeComApiError(-1, "boom"))` text contains `(errcode=-1)` and `"Unknown WeCom internal error"`

---

## Phase B — Drive Migration (21 tools; depends on Phase A)

Move existing drive code from flat layout (`src/api/*`, `src/tools/*`) to modular (`src/modules/drive/`) and update to match spec.

### T-B.0 — [x] Scaffold src/modules/drive/ and move existing files

- **Status**: completed
- **Files**: `src/modules/drive/api/{types,space,file,permission}.ts`, `src/modules/drive/tools/{space-tools,file-tools,permission-tools}.ts`, `src/modules/drive/{resources,prompts,register}.ts`
- **Change**: `git mv` existing `src/api/{space,file,permission,types}.ts` → `src/modules/drive/api/`; same for tools; same for resources and prompts. Create `register.ts` that wires everything via `createApiClient(tm, { baseUrl: DRIVE_BASE_URL })`. Update `src/index.ts` to call `registerDrive(server, tokenManager)`.
- **Blocks**: T-B.1 .. T-B.21
- **Verify**: `bun run typecheck` passes; existing drive tests pass (may need `import` path updates)

### T-B.1 — [x] Create src/schemas/drive.ts

- **Status**: completed
- **Files**: `src/schemas/drive.ts`
- **Spec anchors**: §2.9, §4.3 Key Types
- **Change**: export `FileTypeSchema` (6 values), `FileCreateTypeSchema` (3 values), `FileStatusSchema`, `FileSortTypeSchema`, `FileAuthScopeSchema` (5 values), `ShareUrlAuthSchema` (5 values including 200), `SpaceSecureSettingSchema`
- **Verify**: typecheck; parse test with spec-canonical JSON

### T-B.2 — [x] Drive tool: drive_create_space (rename + validation)

- **Status**: completed
- **Files**: `src/modules/drive/tools/space-tools.ts`, `tests/unit/modules/drive/space_create.test.ts`
- **Spec anchors**: §4.3 `drive_create_space`
- **Change**: rename `wecom_space_create` → `drive_create_space`. Add `validateAuthValue(auth, AUTH_ALLOWED_SPACE_CREATE)` per entry. Keep admin auto-injection. Strip top-level `userid` if accidentally passed (surface as rejection via zod).
- **Verify**: unit tests cover U1-U7 (§5.1) + category A1-A3 (auth subset) + admin-injection path

### T-B.3 — [x] Drive tool: drive_get_space_info (switch endpoint to new_space_info)

- **Status**: completed
- **Files**: `src/modules/drive/api/space.ts`, `src/modules/drive/api/types.ts`, `tests/unit/modules/drive/space_info.test.ts`
- **Spec anchors**: §4.3 `drive_get_space_info`
- **Change**: change endpoint from `space_info` to **`new_space_info`**. Expand `SpaceInfoResponse.space_info` to include `secure_setting: SpaceSecureSetting`. Rename tool.
- **Verify**: unit tests covering U1-U7; fixture `tests/fixtures/drive/space_info.success.json` captured from live

### T-B.4 — [x] Drive tool: drive_rename_space

- **Status**: completed
- **Files**: `src/modules/drive/tools/space-tools.ts`
- **Change**: rename tool; no semantic change
- **Verify**: unit tests U1-U7

### T-B.5 — [x] Drive tool: drive_dismiss_space

- **Status**: completed
- **Files**: `src/modules/drive/tools/space-tools.ts`
- **Change**: rename; ensure `destructiveHint: true` annotation
- **Verify**: unit tests U1-U7 + D1 (destructive annotation)

### T-B.6 — [x] Drive tool: drive_list_files

- **Status**: completed
- **Files**: `src/modules/drive/tools/file-tools.ts`, `src/modules/drive/api/types.ts`
- **Spec anchors**: §4.3 `drive_list_files`
- **Change**: rename. Remove deprecated `userid` param if present. Make sort_type / start / limit REQUIRED (per spec). `limit` max 1000.
- **Verify**: unit tests U1-U7 + G1-G3 (pagination)

### T-B.7 — [x] Drive tool: drive_get_file_info

- **Status**: completed
- **Files**: `src/modules/drive/tools/file-tools.ts`
- **Change**: rename; strip `create_userid` / `update_userid` fields from response type (removed per new WeCom docs)
- **Verify**: unit tests U1-U7

### T-B.8 — [x] Drive tool: drive_download_file

- **Status**: completed
- **Files**: `src/modules/drive/tools/file-tools.ts`
- **Change**: rename; do NOT expose `selected_ticket`
- **Verify**: unit tests U1-U7

### T-B.9 — [x] Drive tool: drive_create_file

- **Status**: completed
- **Files**: `src/modules/drive/tools/file-tools.ts`
- **Spec anchors**: §4.3 `drive_create_file`
- **Change**: rename; restrict `file_type` to `z.enum([1, 3, 4])` (only folder/doc/sheet — not file=2 / form=5 / slides=6 / smartsheet=10)
- **Verify**: unit tests U1-U7 + rejection of file_type=2/5/6

### T-B.10 — [x] Drive tool: drive_upload_file

- **Status**: completed
- **Files**: `src/modules/drive/tools/file-tools.ts`
- **Change**: rename; enforce base64 no data-URI prefix client-side; document 10MB limit in description
- **Verify**: unit tests U1-U7 + base64-format check

### T-B.11 — [x] Drive tool: drive_rename_file

- **Status**: completed
- **Files**: `src/modules/drive/tools/file-tools.ts`, `src/modules/drive/api/types.ts`
- **Spec anchors**: §4.3 `drive_rename_file`
- **Change**: rename; update `FileRenameResponse` to include `file: Omit<FileItem, "url">` (per current WeCom docs — prior spec said no file object, corrected)
- **Verify**: unit tests U1-U7; fixture captured

### T-B.12 — [x] Drive tool: drive_move_file

- **Status**: completed
- **Files**: `src/modules/drive/tools/file-tools.ts`
- **Change**: rename; fileid array input
- **Verify**: unit tests U1-U7

### T-B.13 — [x] Drive tool: drive_delete_file

- **Status**: completed
- **Files**: `src/modules/drive/tools/file-tools.ts`
- **Change**: rename; `destructiveHint: true`
- **Verify**: unit tests U1-U7 + D1

### T-B.14 — [x] Drive tool: drive_add_space_acl

- **Status**: completed
- **Files**: `src/modules/drive/tools/permission-tools.ts`
- **Spec anchors**: §4.3 `drive_add_space_acl`
- **Change**: rename; `validateAuthValue(auth, AUTH_ALLOWED_SPACE_ACL_ADD)` — auth in {1, 7} (NOT 4); per-entry `xorRefinement(['userid', 'departmentid'])`; reject auth=7 for department entries
- **Verify**: unit tests U1-U7 + A1-A3 + X1-X4

### T-B.15 — [x] Drive tool: drive_delete_space_acl

- **Status**: completed
- **Files**: `src/modules/drive/tools/permission-tools.ts`
- **Change**: rename; `SpaceAclDelEntry` (no auth); `destructiveHint: true`
- **Verify**: unit tests U1-U7 + X1-X4 + D1

### T-B.16 — [x] Drive tool: drive_update_space_setting

- **Status**: completed
- **Files**: `src/modules/drive/tools/permission-tools.ts`
- **Spec anchors**: §4.3 `drive_update_space_setting`
- **Change**: rename; PATCH semantics (all fields optional except spaceid); `share_url_no_approve_default_auth: z.enum([1,2,4,5,200])`
- **Verify**: unit tests U1-U7 + C1-C2

### T-B.17 — [x] Drive tool: drive_share_space

- **Status**: completed
- **Files**: `src/modules/drive/tools/permission-tools.ts`
- **Change**: rename; `readOnlyHint: true`; response field is `space_share_url`
- **Verify**: unit tests U1-U7

### T-B.18 — [x] Drive tool: drive_add_file_acl

- **Status**: completed
- **Files**: `src/modules/drive/tools/permission-tools.ts`
- **Spec anchors**: §4.3 `drive_add_file_acl`
- **Change**: rename; `auth: z.literal(1)` only; add `deprecatedFieldsWarning(['type', 'departmentid'], ...)`; `userid` required unconditionally per docs
- **Verify**: unit tests U1-U7 + A1-A3 + deprecated-field warning emitted

### T-B.19 — [x] Drive tool: drive_delete_file_acl

- **Status**: completed
- **Files**: `src/modules/drive/tools/permission-tools.ts`
- **Change**: rename; same deprecation pattern as acl_add; `destructiveHint: true`
- **Verify**: unit tests U1-U7 + D1

### T-B.20 — [x] Drive tool: drive_update_file_setting

- **Status**: completed
- **Files**: `src/modules/drive/tools/permission-tools.ts`
- **Spec anchors**: §4.3 `drive_update_file_setting`
- **Change**: rename; `auth_scope: z.enum([1,2,3,4,5])`; `auth: z.enum([1,4]).optional()`; document that `auth=7` is NOT accepted here (only in space-level)
- **Verify**: unit tests U1-U7 + A1-A3; rejection of `auth=7`

### T-B.21 — [x] Drive tool: drive_share_file

- **Status**: completed
- **Files**: `src/modules/drive/tools/permission-tools.ts`
- **Change**: rename; `readOnlyHint: true`; response field `share_url` (no space_ prefix)
- **Verify**: unit tests U1-U7

### T-B.22 — [x] Drive tool: drive_get_file_permission

- **Status**: completed
- **Files**: `src/modules/drive/tools/permission-tools.ts`, `src/modules/drive/api/types.ts`
- **Spec anchors**: §4.3 `drive_get_file_permission`
- **Change**: rename from `wecom_file_permission`; update response type `FilePermissionResponse` to match current WeCom shape: `share_range` (corp_internal_auth as `number`), `secure_setting`, `inherit_father_auth`, `file_member_list?`, `member_list?`, `co_auth_list?`, `watermark`
- **Verify**: unit tests U1-U7; fixture captured from live for both folder and file cases

### T-B.23 — [x] Drive resources & prompts migration

- **Status**: completed
- **Files**: `src/modules/drive/resources.ts`, `src/modules/drive/prompts.ts`
- **Change**: migrate existing 3 resources (wecom-drive:// URIs) + 3 prompts to module-local files; register via drive `register.ts`; sweep all stale `wecom_*` tool references in resources.ts / prompts.ts to their `drive_*` renames.
- **Verify**: MCP server starts; resources / prompts listed correctly; **zero `wecom_*` literals remain in `src/modules/drive/resources.ts` or `src/modules/drive/prompts.ts`** (grep check); no references to deprecated `userid` param in prompt text.

### T-B.24 — [ ] Drive integration lifecycle tests

- **Status**: pending
- **Files**: `tests/integration/modules/drive/space-lifecycle.test.ts`, `file-lifecycle.test.ts`, `permission-lifecycle.test.ts`
- **Spec anchors**: §5.4
- **Change**: create space → perform file / permission operations → dismiss space in afterAll. Cover at minimum one happy-path per tool.
- **Verify**: `bun run test:integration tests/integration/modules/drive/` all green against live WeCom

### T-B.25 — [x] Audit: delete legacy pre-restructure test directories

- **Status**: completed
- **Kind**: audit
- **Files**: delete `tests/tools/`, `tests/api/`, `tests/auth/`, `tests/setup.ts`, `tests/config.test.ts`, `tests/errors.test.ts`
- **Spec anchors**: §5.2 (test layout — `tests/unit/`, `tests/integration/`, `tests/fixtures/` only)
- **Change**: flat-layout live-API integration tests predating T-B.0 scaffold. They still reference renamed `wecom_*` tool names (T-B.2..22 renamed to `drive_*`) so `bun run test:all` fails on them. Functionality will be re-implemented by T-B.24. `git rm` all listed paths.
- **Verify**: `ls tests/` shows only `unit/ integration/ fixtures/`; `bun run test` / `bun run test:integration` / `bun run test:all` pass; `bun run typecheck` clean; no remaining `wecom_*` tool-name literals in repo (`grep -rn "wecom_" src/ tests/` returns only acceptable matches)
- **Supersedes**: tests that existed before T-B.0 (Phase B retrospective review finding C-1)

### T-B.26 — [x] Refactor: extract shared drive test helpers

- **Status**: completed
- **Kind**: refactor
- **Files**: new `tests/unit/support/drive-test-helpers.ts`; rewrite 22 files under `tests/unit/modules/drive/*.test.ts`
- **Spec anchors**: §5.5 (Reusable test helpers)
- **Change**: extract the `stubApi`/`registerAndGet`/`_registeredTools` reflection pattern currently copy-pasted across 22 drive test files. Provide:
  - `stubApi<T>(overrides: Partial<T>): T` — generic stub factory; un-overridden methods throw "not mocked"
  - `getRegisteredTool(server, name)` — returns `{ handler, inputSchema, annotations }`
  - `getRegisteredPrompt(server, name)` / `getRegisteredResource(server, name)` — parallel helpers for T-B.23 tests
- **Verify**: 423/423 drive tests remain green; helper file < 150 lines; diff shows ≥200 line net reduction across the 22 drive test files; typecheck clean
- **Supersedes**: Phase B retrospective review finding N-4

### T-B.27 — [x] Refactor: narrow FileItem / FileMove / FileCreate / FileSetting types

- **Status**: completed
- **Kind**: refactor
- **Files**: `src/modules/drive/api/types.ts`
- **Spec anchors**: §4.3 `drive_move_file` (line 2427), §4.3 FileItem definitions, §4.3 `drive_create_file` / `drive_update_file_setting`
- **Change**: narrow API-layer types to schema-derived types from `src/schemas/drive.ts`:
  - `FileMoveResponse.file_list.item: Array<Omit<FileItem, "url">>` (spec §4.3 line 2427)
  - `FileItem.file_type: FileType`, `FileItem.file_status: FileStatus` (import from `src/schemas/drive`)
  - `FileCreateRequest.file_type: FileCreateType`
  - `FileSettingRequest.auth_scope: FileAuthScope`, `FileSettingRequest.auth?: 1 | 4`
- **Verify**: `bun run typecheck` clean; 423/423 tests no regression
- **Blocked-by**: T-B.25 (ensure legacy tests are deleted before tightening types, to avoid cascade typecheck failures)
- **Supersedes**: Phase B retrospective review findings I-2, N-2, N-3

### T-B.28 — [x] Chore: bump CLAUDE.md Drive module status Restructure → Done

- **Status**: completed
- **Kind**: chore
- **Files**: `CLAUDE.md`
- **Change**: line 61 (module table) — change Drive row status `Restructure` → `Done`
- **Verify**: `grep Restructure CLAUDE.md` returns no matches
- **Supersedes**: Phase B retrospective review finding S-3

---

## Deferred / Backlog (post-review findings)

Captured during retrospective reviews. Not scheduled — revisit at appropriate phase.

**Phase B (2026-04-21):**
- **drive_add_space_acl admin-cap preflight** (spec §4.3 line 2495) — add preflight via `drive_get_space_info` to count existing admins ≤3 before submitting. Currently relies on WeCom errcode 50080 surface. Revisit Phase C or on user request.
- **Chunked upload decision** — `src/modules/drive/api/file.ts` exports `uploadInit`/`uploadPart` and `src/modules/drive/api/types.ts` defines request/response types, but no MCP tool exposes them (`drive_upload_file` description: "Chunked upload intentionally not exposed"). Decide: delete dead API surface, OR keep as future-hook with explicit comment. Revisit Phase F when considering API coverage.

**Phase C (2026-04-21):**
- **Tighten `ContactGetUserResponse` type** — currently `WeComBaseResponse & User` where `UserSchema` is passthrough; runtime strips privacy fields but type still advertises them. Consider `WeComBaseResponse & Omit<User, UserPrivacyField>` (imports from `src/util/privacy.ts`). Low-impact since MCP layer consumes as JSON; caller-readability improvement. File: `src/modules/contact/api/types.ts:67`.
- **Extract per-tool `registerAndGet` / `stubApi` helpers** — 3 contact test files open-code the same closure pattern (same issue Phase B faced at 22-file scale via T-B.26). Re-visit: Phase D did NOT re-copy `registerAndGet` (6 approval test files use shared `getRegisteredTool` from drive-test-helpers), so the threshold isn't crossed yet. Still relevant if Doc module (Phase E, 45 tools) replicates the pattern.

**Phase D (2026-04-21):**
- **Server-deferred WeCom constraints** (consciously not enforced at input layer; rely on WeCom's 301057/301086 catalogued errors):
  - `ApplyFileValue.files` global 6-cap across all File controls per approval (per-control `.max(6)` remains)
  - Overtime (`Attendance.type=5`) time span <=7 days
  - `SliceInfo.day_items[].duration` multiples (halfday-overtime=8640s, halfday-other=43200s, hour=360s)
  - Tips plain+link <=800 chars / URL <=600 chars / one-link-per-sub_text
  - Vacation/Attendance `require:0` / `un_print:1` restriction (spec §4.2 line 1117)
- **Collapse module test-helpers** — `tests/unit/support/{contact,approval}-test-helpers.ts` each add only 2 stub factories (`stubXxxApi`). A generic `stubApi<T>(overrides: Partial<T>): T` in drive-test-helpers could subsume both, letting the per-module files be deleted. ~60 lines removable.
- **`ListInstancesRequestSchema` + `ApplyEventRequestSchema` composite schemas unused** — MCP path uses field schemas. Decide: keep as reserved API for future CLI/bulk tooling, or delete. Inline comment added in src/schemas/approval.ts as reminder.
- **`UnixSecondsStringSchema` leading-zero permissiveness** — `/^\d+$/` accepts `"0"` / `"000000000"`. Defensive tightening to `/^[1-9]\d*$/` if ever needed; handler's `end>start` sanity check catches degenerate values today.
- **Handler bare `Error` throws vs structured error** — cross-field rejections in `approval_apply_event` + `approval_list_instances` use `new Error(...)` which surfaces via `formatMcpError` without an errcode. Consider a lightweight `ValidationError` sibling of `WeComApiError` to carry codes like `client-side-span-exceeded`.

---

## Phase C — Contact Module (3 tools; depends on Phase A)

### T-C.0 — [x] Scaffold src/modules/contact/

- **Status**: completed
- **Files**: `src/modules/contact/api/{types,department,user}.ts`, `src/modules/contact/tools/contact-tools.ts`, `src/modules/contact/register.ts`
- **Change**: create directory structure with empty stubs; wire `createApiClient(tm, { baseUrl: CONTACT_BASE_URL })`
- **Blocks**: T-C.1 .. T-C.4

### T-C.1 — [x] Contact types + schemas

- **Status**: completed
- **Files**: `src/modules/contact/api/types.ts`, `src/schemas/contact.ts` (if desired or co-locate)
- **Spec anchors**: §4.1 Key Types
- **Change**: define `Department`, `User` interfaces + matching zod schemas
- **Verify**: typecheck

### T-C.2 — [x] Contact tool: contact_list_departments

- **Status**: completed
- **Files**: `src/modules/contact/api/department.ts`, `src/modules/contact/tools/contact-tools.ts`, `tests/unit/modules/contact/list_departments.test.ts`
- **Spec anchors**: §4.1 `contact_list_departments`
- **Change**: implement via `ApiClient.get('department/list', { id })`; `id` optional; `readOnlyHint: true`
- **Verify**: unit tests U1-U7; fixture `tests/fixtures/contact/list_departments.success.json` captured

### T-C.3 — [x] Contact tool: contact_list_users

- **Status**: completed
- **Files**: `src/modules/contact/api/user.ts`, `src/modules/contact/tools/contact-tools.ts`, `tests/unit/modules/contact/list_users.test.ts`
- **Spec anchors**: §4.1 `contact_list_users`
- **Change**: implement via `ApiClient.get('user/list', { department_id })`; apply `stripUserListPrivacy` on response before MCP layer
- **Verify**: unit tests U1-U7 + P1-P2 (privacy stripping); test feeds mock response with all 13 privacy fields → assert all absent

### T-C.4 — [x] Contact tool: contact_get_user

- **Status**: completed
- **Files**: `src/modules/contact/api/user.ts`, `src/modules/contact/tools/contact-tools.ts`, `tests/unit/modules/contact/get_user.test.ts`
- **Spec anchors**: §4.1 `contact_get_user`
- **Change**: implement via `ApiClient.get('user/get', { userid })`; apply `stripUserPrivacy`; `userid: z.string().min(1).max(64)`
- **Verify**: unit tests U1-U7 + P1-P2; fixture captured

### T-C.5 — [ ] Contact integration test

- **Status**: pending
- **Files**: `tests/integration/modules/contact/contact.test.ts`
- **Change**: live smoke test: `contact_list_departments(root)` → `contact_list_users(dept)` → `contact_get_user(TEST_USERID)`
- **Verify**: against live WeCom, all three calls succeed; no privacy fields present in responses

---

## Phase D — Approval Module (6 tools; depends on Phase A)

### T-D.0 — [x] Scaffold src/modules/approval/

- **Status**: completed
- **Files**: `src/modules/approval/api/{types,approval,template}.ts`, `src/modules/approval/tools/{approval-tools,template-tools}.ts`, `src/modules/approval/register.ts`
- **Change**: directory structure + register.ts wiring `APPROVAL_BASE_URL`
- **Blocks**: T-D.1 .. T-D.7

### T-D.1 — [x] Approval types + schemas

- **Status**: completed
- **Files**: `src/modules/approval/api/types.ts`, `src/schemas/approval.ts`
- **Spec anchors**: §4.2 Shared Types, Key Types
- **Change**: define `LangText`, `ControlType` (17 writable + 2 read-only = 18 including Formula; +PunchCorrection for instances = 19), all 11 `ControlDefinition` variants + 13 `TemplateControlDefinition` variants, `ApplyControlValue` discriminated union (15 variants), `ControlInstance` read-side union (18 variants), `SpStatus`, `SliceInfo` + `ApplySliceInfo`, `ProcessConfig`, `ProcessNode`, `SpRecord`, `ApprovalDetail`, full request/response shapes
- **Verify**: typecheck; representative parse tests for each discriminated union

### T-D.2 — [x] Approval tool: approval_create_template

- **Status**: completed
- **Files**: `src/modules/approval/api/template.ts`, `src/modules/approval/tools/template-tools.ts`, `tests/unit/modules/approval/create_template.test.ts`
- **Spec anchors**: §4.2 `approval_create_template`
- **Change**: implement; 11 control-config variants validated by zod discriminated union; enforce constraints (name ≤ 40 chars, control id format, Vacation/Attendance mutual exclusion within template, Table.children restrictions)
- **Verify**: unit tests U1-U7; tests for each constraint; fixture captured

### T-D.3 — [x] Approval tool: approval_update_template

- **Status**: completed
- **Files**: `src/modules/approval/api/template.ts`, `src/modules/approval/tools/template-tools.ts`
- **Change**: reuse `ControlDefinition` from create; require `template_id`; surface 301115 correctly
- **Verify**: unit tests U1-U7

### T-D.4 — [x] Approval tool: approval_get_template

- **Status**: completed
- **Files**: `src/modules/approval/api/template.ts`, `src/modules/approval/tools/template-tools.ts`
- **Spec anchors**: §4.2 `approval_get_template`
- **Change**: implement; response uses `TemplateControlDefinition` (read-side with extras like `op_relations`, `vacation_list`, `stat_field`, `exp_type`, Formula); `readOnlyHint: true`
- **Verify**: unit tests U1-U7 + E1-E2 (forward compat for unknown enum variants); fixture captured

### T-D.5 — [x] Approval tool: approval_apply_event

- **Status**: completed
- **Files**: `src/modules/approval/api/approval.ts`, `src/modules/approval/tools/approval-tools.ts`
- **Spec anchors**: §4.2 `approval_apply_event`
- **Change**: implement; `ApplyControlValue` discriminated union (15 variants); forbid Tips/Formula/PunchCorrection in `apply_data.contents`; halfday time alignment via `alignToHalfDay`; `summary_list` 1-3 rows, each ≤ 20 chars; `process` required when `use_template_approver=0`
- **Verify**: unit tests U1-U7 + F1-F2 (preflight) + T1-T2 (time alignment)

### T-D.6 — [x] Approval tool: approval_get_detail

- **Status**: completed
- **Files**: `src/modules/approval/api/approval.ts`, `src/modules/approval/tools/approval-tools.ts`
- **Spec anchors**: §4.2 `approval_get_detail`
- **Change**: implement; response `ControlInstance` union (18 variants including PunchCorrection + Formula); parse `applyer` vs `batch_applyer` (mutually exclusive); `sp_record[]` + `process_list.node_list[]`
- **Verify**: unit tests U1-U7 + E1-E2; fixture covers all 18 ControlInstance variants

### T-D.7 — [x] Approval tool: approval_list_instances

- **Status**: completed
- **Files**: `src/modules/approval/api/approval.ts`, `src/modules/approval/tools/approval-tools.ts`
- **Spec anchors**: §4.2 `approval_list_instances`
- **Change**: implement; time-span refinement ≤ 31 days; cursor pagination (`new_cursor`/`new_next_cursor`); `ApprovalFilterKey` enum; `record_type` 1-9 enum
- **Verify**: unit tests U1-U7 + G1-G3 + time-span rejection

### T-D.8 — [ ] Approval integration tests

- **Status**: pending
- **Files**: `tests/integration/modules/approval/template-lifecycle.test.ts`, `apply-loop.test.ts`, `list-instances.test.ts`
- **Change**: template lifecycle (create/update/get/delete via UI); self-approval loop (get_template → apply_event with creator=approver=TEST_USERID → get_detail); list_instances with filters
- **Verify**: all integration tests pass against live WeCom with `TEST_APPROVAL_TEMPLATE_ID` pre-configured

### T-D.9 — [x] feat: approval template registry via MCP Resources

- **Status**: completed
- **Kind**: feature
- **Spec anchors**: §4.2 Approval (new subsection "Resources"), §2.3 cache directory convention
- **Files**: `docs/specs.md`, `CLAUDE.md`, `src/modules/approval/cache.ts` (new), `src/modules/approval/resources.ts` (new), `src/modules/approval/register.ts` (wire resources), `src/modules/approval/tools/template-tools.ts` (write-through), `tests/unit/modules/approval/cache.test.ts` (new), `tests/unit/modules/approval/resources.test.ts` (new), `tests/unit/modules/approval/template-tools.test.ts` (assert write-through), `tests/integration/smoke.test.ts` (assert approval resources registered)
- **Change**: Reopens the "stateless approval" decision (prior claude-mem #5404). WeCom has no list_templates API, so LLMs can't discover templates created in past sessions. Solution: MCP Resources protocol (the standard MCP primitive for addressable state) backed by a local JSON cache at `~/.wecom-mcp/<corp_id>/approval-templates.json`. Three resources: (1) `wecom-approval://templates` — list all cached templates; (2) `wecom-approval://templates/{template_id}` — single template metadata + cached definition. Write-through: `approval_create_template` auto-writes cache on success; `approval_update_template` refreshes cache; `approval_get_template` opportunistically upserts. Cache stores `{template_id, name, created_at, last_fetched_at, definition?}` — definition is optional (heavy) and populated only when `get_template` was called. Per-corp isolation via filename keyed by corp_id. Stateless server principle softened (documented in spec as explicit trade-off). Reviewer findings C1 (path traversal guard on corpId), I1 (atomic rename + per-instance write serialization), I2 (best-effort cache — failures swallowed so LLM doesn't retry duplicates) addressed in fix commit e737e95.
- **Verify**: U1-U7 for cache operations (read/write/list/upsert); MCP Resources registered and enumerable; write-through path tested at tool handler level; integration smoke asserts 3 resources registered under approval

### T-D.11 — [x] bugfix: GetTemplateResponse shape mismatches WeCom API

- **Status**: completed
- **Kind**: bugfix
- **Supersedes**: T-D.4 (`approval_get_template` implementation), T-D.9 (name extraction in template-tools write-through)
- **Spec anchors**: §4.2 `approval_get_template` Request/Response
- **Files**: `src/modules/approval/api/types.ts`, `src/modules/approval/tools/template-tools.ts`, `tests/fixtures/approval/get_template.success.json`, `tests/unit/modules/approval/get_template.test.ts`, `docs/specs.md` §4.2
- **Change**: Live test against corp `ww1a4ab26cac30f5dd` template `3WNgn5gpCjhfaLA89J4aq3vVFxZGG6UrqQfeZtnC` revealed WeCom's `gettemplatedetail` response has `template_names` and `template_content` at the RESPONSE ROOT, NOT wrapped inside `template_detail`. Our TypeScript type declared `GetTemplateResponse { template_detail: TemplateDetail }`; fixture matched the wrong shape; assertions verified the wrong shape; write-through extraction in T-D.9 read from the wrong path — so `name_from_api` was always undefined in practice. RED test first: update fixture to reality, existing `data.template_detail.*` assertions must go red. Then flatten type, adjust handler extraction, re-run live script to confirm zh_CN name is now captured.
- **Verify**: fixture updated to live-captured shape; GetTemplateResponse type extends WeComBaseResponse + TemplateDetail directly; 13 existing get_template unit tests updated to flat shape all green; live `bun run scripts/cache-template.ts <id>` reports `cached as "<zh_CN name>"` not `(no zh_CN name)`; spec §4.2 clarifies the flat-response shape explicitly.

### T-D.12 — [x] feat: TemplateCache eviction (primitive + MCP tool + CLI)

- **Status**: completed
- **Kind**: feature
- **Spec anchors**: §4.2 Approval (Tools count 6→7, Resources cache management subsection)
- **Files**: `src/modules/approval/cache.ts`, `src/modules/approval/tools/template-tools.ts` (new tool), `tests/unit/modules/approval/cache.test.ts`, `tests/unit/modules/approval/evict_template_cache.test.ts` (new), `tests/unit/support/approval-test-helpers.ts` (stub adds evict), `tests/integration/smoke.test.ts` (EXPECTED_TOOLS + count 75→76), `scripts/uncache-template.ts` (new), `docs/specs.md` §4.2, `CLAUDE.md` (count 75→76)
- **Change**: WeCom has no `delete_template` API — only the admin UI removes templates server-side. After the user manually deletes a template in WeCom, they need a way to tell the MCP "forget that one". Three layers: (1) cache primitive `evict(template_id)` returns true iff existed, idempotent, serialized via writeChain; (2) new MCP tool `approval_evict_template_cache(template_id)` so the LLM can do this conversationally ("我刚在企微后台删了 tpl_xxx, 请更新缓存"); (3) CLI `scripts/uncache-template.ts` mirrors cache-template.ts for admin/dev convenience. Tool description MUST clarify: this only affects local cache, not WeCom server. Tool annotations: `destructiveHint: true` (irreversible local data loss); no readOnlyHint. Total tool count 75 → 76.
- **Verify**: 3 unit tests for cache.evict; 5 unit tests for tool (success, missing-id-returns-false, U2/U3 zod, U4 errcode passthrough not applicable since no API call); CLI script lists current state + evicts; smoke test count + EXPECTED_TOOLS updated.

### T-D.10 — [ ] refactor: cap or evict cached template definitions

- **Status**: pending
- **Kind**: refactor
- **Supersedes**: T-D.9 (addresses reviewer finding I3)
- **Files**: `src/modules/approval/cache.ts`, `docs/specs.md` §4.2, tests
- **Change**: `recordFetch` currently stores the FULL `approval_get_template` response body in the local cache. A corp with many templates × many controls can balloon the JSON file; every read/write rewrites the whole file. Options to consider: (a) drop `definition` entirely — resources return only metadata, LLM calls `approval_get_template` to fetch body on demand (simpler, recommended); (b) cap to a max total size / LRU evict; (c) TTL on `definition` only. Requires spec amendment first (§4.2 currently documents `definition` as an intentional field).
- **Verify**: cache file size bounded under stress; existing write-through tests stay green.

### T-E.0 — [x] Scaffold src/modules/doc/

- **Status**: completed
- **Files**: `src/modules/doc/api/{types,document,content,smartsheet,form,permission,image}.ts`, `src/modules/doc/tools/{doc-management-tools,doc-content-tools,smartsheet-tools,form-tools,permission-tools,image-tools}.ts`, `src/modules/doc/register.ts`
- **Change**: directory + empty stubs + register.ts wiring `DOC_BASE_URL`
- **Blocks**: all Phase E tasks

### T-E.1 — [x] Doc schemas

- **Status**: completed
- **Files**: `src/schemas/doc.ts`, `src/schemas/smartsheet.ts`, `src/schemas/form.ts`
- **Spec anchors**: §2.9, §4.4 Shared Types throughout
- **Change**: define zod schemas for `DocType`, `DocNodeType` (9-value), all node-property enums (AlignmentType, TextDirection, PageOrientation, LineSpacingRule, TextVerticalAlign, TableHorizontalAlignmentType, TableLayoutType, VerticalAlignment, AddonSourceType, RelativeFromHorizontal/Vertical, WrapText); for SmartSheet: `FieldType` 24-value, `ViewType` 5-value, all field-property types, `CellValue` discriminated union (12 variants), `CellValueKeyType`, content-permission enums (`ContentRuleType`, `SheetPriv`, `FieldRangeType`, `RecordRangeType`, `ContentRecordOper`, `OtherPriv`); for Forms: `FormReplyType` 14-value, `QuestionExtendSetting` discriminated union (11 variants), `FillOutAuth`, `RepeatType`, `ForkFinishType`, `FormStatReqType`
- **Verify**: typecheck; parse tests for each discriminated union

### Doc Management (5 tools): T-E.2 .. T-E.6

### T-E.2 — [x] doc_create

- **Status**: completed
- **Spec anchors**: §4.4 `doc_create`
- **Change**: `doc_type: z.enum([3,4,10])`; spaceid/fatherid paired refinement; `doc_name` ≤ 255 chars
- **Verify**: U1-U7 + paired-field refinement tests

### T-E.3 — [x] doc_rename

- **Status**: completed
- **Spec anchors**: §4.4 `doc_rename`
- **Change**: `xorRefinement(['docid', 'formid'])`
- **Verify**: U1-U7 + X1-X4

### T-E.4 — [x] doc_delete

- **Status**: completed
- **Change**: `xorRefinement(['docid', 'formid'])`; `destructiveHint: true`
- **Verify**: U1-U7 + X1-X4 + D1

### T-E.5 — [x] doc_get_info

- **Status**: completed
- **Spec anchors**: §4.4 `doc_get_info`
- **Change**: `docid` ONLY (NO formid) — use `exclusiveFieldsRefinement(['formid'])`; `readOnlyHint: true`
- **Verify**: U1-U7 + rejection of formid

### T-E.6 — [x] doc_share

- **Status**: completed
- **Change**: `xorRefinement(['docid', 'formid'])`; `readOnlyHint: true`
- **Verify**: U1-U7 + X1-X4

### Content Editing (5 tools): T-E.7 .. T-E.11

### T-E.7 — [x] doc_get_content

- **Status**: completed
- **Spec anchors**: §4.4 `doc_get_content`
- **Change**: large nested response — `DocNode` tree (9 types); lenient enum for forward compat
- **Verify**: U1-U7 + E1-E2

### T-E.8 — [x] doc_edit_content

- **Status**: completed
- **Spec anchors**: §4.4 `doc_edit_content`, index-shift algorithm
- **Change**: batch ≤ 30; atomic (all-or-nothing); 8 operation types via `z.union`; version drift ≤ 100; inline validators for Range/Table/color/InsertImage
- **Verify**: U1-U7 + B1 (at limit 30) + B2 (>30 rejected — NOT chunked since atomicity required); preflight test

### T-E.9 — [x] doc_get_sheet_properties

- **Status**: completed
- **Change**: `readOnlyHint: true`; preflight for `doc_edit_sheet`
- **Verify**: U1-U7

### T-E.10 — [x] doc_get_sheet_range_data

- **Status**: completed
- **Spec anchors**: §4.4 `doc_get_sheet_range_data`
- **Change**: A1 notation validation (regex); range limits documented; `GridData` response type; `CellValue` (text/link) with forward-compat
- **Verify**: U1-U7 + A1-format tests + E1-E2

### T-E.11 — [x] doc_edit_sheet

- **Status**: completed
- **Spec anchors**: §4.4 `doc_edit_sheet`, partial-failure recovery
- **Change**: batch ≤ 5; NON-atomic (parse partial responses); 4 operation variants (`add_sheet_request` / `delete_sheet_request` / `update_range_request` / `delete_dimension_request`); handler surfaces `responses[]` even on error
- **Verify**: U1-U7 + B1 + B2 (reject >5, no chunking due to partial-failure semantics); partial-failure simulation test

### SmartSheet (25 tools, grouped): T-E.12 .. T-E.36

### T-E.12 — [x] doc_smartsheet_add_sheet

- **Status**: completed
- **Spec anchors**: §4.4 `doc_smartsheet_add_sheet`
- **Verify**: U1-U7

### T-E.13 — [x] doc_smartsheet_delete_sheet

- **Status**: completed
- **Change**: `destructiveHint: true`; cascades
- **Verify**: U1-U7 + D1

### T-E.14 — [x] doc_smartsheet_update_sheet

- **Status**: completed
- **Change**: only `title` modifiable
- **Verify**: U1-U7

### T-E.15 — [x] doc_smartsheet_get_sheet

- **Status**: completed
- **Change**: `need_all_type_sheet` default false; returns `SmartSheetListItem[]` (distinct from add-side SmartSheetProperties); `SmartSheetType` lenient for forward compat
- **Verify**: U1-U7 + E1

### T-E.16 — [x] doc_smartsheet_add_view

- **Status**: completed
- **Spec anchors**: §4.4 `doc_smartsheet_add_view`
- **Change**: conditional refinement — Gantt requires `property_gantt`, Calendar requires `property_calendar`, others forbid both
- **Verify**: U1-U7 + C1-C2

### T-E.17 — [x] doc_smartsheet_delete_views

- **Status**: completed
- **Change**: batch (plural); `destructiveHint: true`
- **Verify**: U1-U7 + D1

### T-E.18 — [x] doc_smartsheet_update_view

- **Status**: completed
- **Change**: PATCH semantics; `ViewColorCondition.id` discriminates create vs update per entry
- **Verify**: U1-U7

### T-E.19 — [x] doc_smartsheet_get_views

- **Status**: completed
- **Change**: pagination (total/has_more/next); responses include `property`
- **Verify**: U1-U7 + G1-G3

### T-E.20 — [x] doc_smartsheet_add_fields

- **Status**: completed
- **Spec anchors**: §4.4 `doc_smartsheet_add_fields`
- **Change**: 18 `AddField` discriminated variants per field_type-to-property mapping; 150-field cap; reject `FIELD_TYPE_FORMULA` (read-only)
- **Verify**: U1-U7; one test per field_type / property mapping

### T-E.21 — [x] doc_smartsheet_delete_fields

- **Status**: completed
- **Change**: batch; `destructiveHint: true`
- **Verify**: U1-U7 + D1

### T-E.22 — [x] doc_smartsheet_update_fields

- **Status**: completed
- **Change**: field_type immutable; at least one of field_title/property must change
- **Verify**: U1-U7 + C1-C2

### T-E.23 — [x] doc_smartsheet_get_fields

- **Status**: completed
- **Change**: filter by `view_id` / `field_ids` / `field_titles`; pagination WITHOUT has_more/next (compute via `offset + length < total`)
- **Verify**: U1-U7 + G1-G3 adapted

### T-E.24 — [x] doc_smartsheet_add_records

- **Status**: completed
- **Spec anchors**: §4.4 `doc_smartsheet_add_records`
- **Change**: batch ≤ 500 (`BATCH_LIMITS.recordAdd`) + `chunkBatch`; forbidden field types (CREATED_TIME/MODIFIED_TIME/CREATED_USER/MODIFIED_USER/FORMULA/REFERENCE/WWGROUP/AUTONUMBER); `CellValue` 10 variants; preflight `doc_smartsheet_get_fields`
- **Verify**: U1-U7 + B1-B3 + F1-F2

### T-E.25 — [x] doc_smartsheet_delete_records

- **Status**: completed
- **Change**: batch ≤ 500; `destructiveHint: true`
- **Verify**: U1-U7 + B1-B3 + D1

### T-E.26 — [x] doc_smartsheet_update_records

- **Status**: completed
- **Change**: batch ≤ 500; partial cell update; same forbidden fields as add
- **Verify**: U1-U7 + B1-B3

### T-E.27 — [x] doc_smartsheet_get_records

- **Status**: completed
- **Spec anchors**: §4.4 `doc_smartsheet_get_records`
- **Change**: `filter_spec`/`sort` mutually exclusive refinement; `field_titles`/`field_ids` bound to `key_type`; returns `FullRecord` (richer than CommonRecord); pagination; read-side CellValue adds REFERENCE + AUTONUMBER; CellUserValue read-side has id_type + tmp_external_userid + agentid
- **Verify**: U1-U7 + C1-C2 (mutual exclusion) + G1-G3 + E1

### T-E.28 — [x] doc_smartsheet_add_field_group

- **Status**: completed
- **Change**: 150 group cap, 150 fields/group cap, exclusive membership
- **Verify**: U1-U7

### T-E.29 — [x] doc_smartsheet_delete_field_groups

- **Status**: completed
- **Change**: batch (plural); members survive ungrouped; `destructiveHint: true`
- **Verify**: U1-U7 + D1

### T-E.30 — [x] doc_smartsheet_update_field_group

- **Status**: completed
- **Change**: `children` as full replacement (not delta)
- **Verify**: U1-U7

### T-E.31 — [x] doc_smartsheet_get_field_groups

- **Status**: completed
- **Change**: standard pagination
- **Verify**: U1-U7 + G1-G3

### T-E.32 — [x] doc_smartsheet_get_content_priv

- **Status**: completed
- **Change**: `type: z.enum([1, 2])`; when type=2, `rule_id_list` required
- **Verify**: U1-U7 + C1-C2

### T-E.33 — [x] doc_smartsheet_update_content_priv

- **Status**: completed
- **Change**: complex conditional refinements (type=1 requires field_default_rule, type=2 forbids it); `record_priv` required when priv=2/3; CREATED_USER literal for record-creator match
- **Verify**: U1-U7 + C1-C2 + boundary tests for priv_list

### T-E.34 — [x] doc_smartsheet_create_content_priv_rule

- **Status**: completed
- **Change**: `name` uniqueness; 20-rule cap
- **Verify**: U1-U7

### T-E.35 — [x] doc_smartsheet_update_content_priv_rule_members

- **Status**: completed
- **Change**: per-rule 50-member cap
- **Verify**: U1-U7

### T-E.36 — [x] doc_smartsheet_delete_content_priv_rule

- **Status**: completed
- **Change**: cannot delete type=1 (all-member); only type=2; `destructiveHint: true`
- **Verify**: U1-U7 + D1

### Form (5 tools): T-E.37 .. T-E.41

### T-E.37 — [x] doc_create_form

- **Status**: completed
- **Spec anchors**: §4.4 `doc_create_form`
- **Change**: 14 `FormReplyType` variants with 11 `QuestionExtendSetting` variants; 200-question cap; `fill_in_range` required when timed_repeat; `timed_finish` vs `timed_repeat_info` mutually exclusive
- **Verify**: U1-U7 + C1-C2

### T-E.38 — [x] doc_modify_form

- **Status**: completed
- **Spec anchors**: §4.4 `doc_modify_form`
- **Change**: `oper: z.enum([1,2])` with conditional refinement — oper=2 restricts `fill_out_auth` to {0,1}; mark deleted with `status: 2`
- **Verify**: U1-U7 + C1-C2

### T-E.39 — [x] doc_get_form_info

- **Status**: completed
- **Change**: `FormInfoRead` includes `rule_ctime`/`rule_mtime` + `repeated_id[]`
- **Verify**: U1-U7

### T-E.40 — [x] doc_get_form_statistic

- **Status**: completed
- **Change**: `req_type` 1|2|3; conditional start_time/end_time (required when req_type=2, day-aligned); pagination
- **Verify**: U1-U7 + C1-C2 + T1-T2 (day alignment) + G1-G3

### T-E.41 — [x] doc_get_form_answer

- **Status**: completed
- **Change**: batch ≤ 100; preflight chain `doc_get_form_info` → `doc_get_form_statistic`; `FormReplyItem` 8 *_reply variants; anonymous submissions omit identity fields
- **Verify**: U1-U7 + B1-B3 + F1-F2

### Permission (4 tools): T-E.42 .. T-E.45

### T-E.42 — [x] doc_get_permission

- **Status**: completed
- **Change**: `docid` only (no formid); Doc-side permission types (distinct from Drive's)
- **Verify**: U1-U7

### T-E.43 — [x] doc_set_join_rule

- **Status**: completed
- **Change**: PATCH semantics; coupling refinements; admin precondition; `update_co_auth_list` flag semantics
- **Verify**: U1-U7 + C1-C2

### T-E.44 — [x] doc_set_member

- **Status**: completed
- **Change**: batch ≤ 100 each for add/del; `xorRefinement(['userid', 'tmp_external_userid'])` per entry; `auth: z.enum([1,2,7])`
- **Verify**: U1-U7 + B1-B3 + X1-X4 + A1-A3

### T-E.45 — [x] doc_set_security

- **Status**: completed
- **Change**: PATCH semantics; endpoint `mod_doc_safty_setting` (typo preserved); `enable_readonly_comment` NOT writable
- **Verify**: U1-U7 + C1-C2

### T-E.46 — [x] doc_upload_image

- **Status**: completed
- **Spec anchors**: §4.4 `doc_upload_image`
- **Change**: endpoint `image_upload` (NOT `upload_doc_image`); base64 no data-URI; response fields typed as number despite doc claims
- **Verify**: U1-U7

### T-E.47 — [ ] Doc integration tests

- **Status**: pending
- **Files**: `tests/integration/modules/doc/doc-lifecycle.test.ts`, `smartsheet-lifecycle.test.ts`, `content-priv-lifecycle.test.ts`, `form-lifecycle.test.ts`, `permission-lifecycle.test.ts`
- **Change**: per-subdomain lifecycle tests with create → exercise → cleanup
- **Verify**: all against live WeCom; fixtures captured for unit tests

### T-E.48 — [x] audit: content_priv endpoint paths align with spec

- **Status**: completed
- **Kind**: audit
- **Spec anchors**: §4.4 lines 3707-3711 (content_priv endpoint table)
- **Supersedes**: T-E.32, T-E.33, T-E.35
- **Files**: `src/modules/doc/api/smartsheet.ts`
- **Change**: correct 3 content_priv endpoint paths to match spec table — `get`→`get_sheet_priv`, `update`→`update_sheet_priv`, `update_rule_members`→`mod_rule_member`. Trust spec (pre-written against WeCom official docs); empirical verification deferred to T-E.47 with live credentials. `create_rule` and `delete_rule` already correct — no change.
- **Verify**: typecheck + 1244 existing tests still green (stubs bypass path); grep confirms 3 corrected paths

### T-E.49 — [x] audit: consolidate Doc auth schemas / remove dead constants

- **Status**: completed

### T-E.50 — [x] audit: unify tool naming to verb-first across all modules

- **Status**: completed
- **Kind**: audit
- **Spec anchors**: §3.2 Naming (rewritten to strict verb-first)
- **Supersedes**: T-A.* (drive tools), T-E.32, T-E.33, T-E.34, T-E.35, T-E.36 (smartsheet content_priv)
- **Files**: `CLAUDE.md`, `docs/specs.md`, `docs/tasks.md`, `src/modules/drive/tools/*.ts`, `src/modules/doc/tools/smartsheet-tools.ts`, `tests/unit/modules/drive/*.test.ts` (21 renamed), `tests/unit/modules/doc/smartsheet_content_priv_*.test.ts` (5 renamed)
- **Change**: Rename 26 tools to `<module>_[<sub-module>_]<verb>_<target>` shape. 21 drive tools (entity-action → verb-target with `get_` prefix for info queries, plural for list results, `update_` prefix for settings); 5 smartsheet content_priv tools (entity last → verb-first). Rewrite specs.md §3.2 + CLAUDE.md naming rule to single strict pattern. Pre-client dev phase — breaking renames acceptable.
- **Verify**: all 1244 tests green; typecheck clean; grep confirms zero pre-rename strings remain in `src/` or `tests/`
- **Kind**: audit
- **Spec anchors**: §3 conventions (single-source-of-truth for shared schemas)
- **Supersedes**: T-E.42, T-E.44, T-E.45
- **Files**: `src/util/validators.ts`, `tests/unit/util/validators.test.ts`, `src/modules/doc/tools/permission-tools.ts`
- **Change**: (1) delete `AUTH_ALLOWED_DOC_MEMBER` / `AUTH_ALLOWED_DOC_DEPT` from validators.ts + matching test assertions (dead code — Phase E inlined zod unions instead). (2) In permission-tools.ts, import `DocAuthSchema` / `DocCorpAuthSchema` from `src/schemas/auth.ts` and remove the local inline `DocAuth` / `DocCorpAuth` re-declarations — drops the triple-definition drift risk.
- **Verify**: all tests green; no behavior change

---

## Phase F — Bootstrap, Config & Docs (depends on all modules)

### T-F.1 — [x] Update src/index.ts bootstrap

- **Status**: completed
- **Files**: `src/index.ts`
- **Spec anchors**: §2.3
- **Change**: rewrite to call `registerContact / registerApproval / registerDrive / registerDoc` in that order; pass shared `tokenManager`
- **Verify**: MCP server starts; `tools/list` returns all 75 tools

### T-F.2 — [x] Update CLAUDE.md to reflect final structure

- **Status**: completed
- **Files**: `CLAUDE.md`
- **Change**: update directory section, tool counts (3 / 6 / 21 / 45 = 75), commands, schema/util file listing
- **Verify**: CLAUDE.md links resolve; counts match spec §1

### T-F.3 — [x] Update .env.example with test variables

- **Status**: completed
- **Files**: `.env.example`
- **Change**: add `TEST_USERID`, `TEST_DEPARTMENT_ID`, `TEST_APPROVAL_TEMPLATE_ID` alongside existing runtime vars
- **Verify**: integration test suite reads all vars without "missing" errors

### T-F.4 — [x] End-to-end smoke test

- **Status**: completed
- **Files**: `tests/integration/smoke.test.ts`
- **Change**: spin up MCP server, enumerate tools via `server.tools`, assert count = 75 and all expected tool names present
- **Verify**: `bun run test:integration tests/integration/smoke.test.ts` green

### T-F.5 — [x] Coverage report

- **Status**: completed
- **Files**: `package.json` (coverage script)
- **Spec anchors**: §5.6
- **Change**: add `bun test --coverage` script; validate ≥ 80% line coverage
- **Verify**: coverage report ≥ 80%

### T-F.6 — [x] Final CLAUDE.md cross-check

- **Status**: completed
- **Files**: `CLAUDE.md` + `docs/specs.md` + `docs/tasks.md`
- **Change**: verify all three documents agree on tool counts, module layout, convention rules
- **Verify**: manual diff / spec-reviewer agent pass

---

---

## Phase G — Distribution & Publishing

### T-G.1 — [x] feat: publish to npm as v0.1.0 (bunx + npx compatible)

- **Status**: completed
- **Kind**: feature
- **Spec anchors**: new §7 Distribution (to be added)
- **Files**: `package.json`, `src/index.ts` (shebang), `README.md` (new), `LICENSE` (new), new `build` script using `bun build`, `.npmignore` or `files` field
- **Change**: Package currently runs from source via `bun run start`. For `bunx wecom-mcp-*` / `npx wecom-mcp-*` distribution: (1) compile TS → single `dist/index.js` via `bun build --target node`; (2) rewrite shebang to `#!/usr/bin/env node` in output (npx uses node, not bun); (3) set `bin` → `dist/index.js`; (4) `files: ["dist", "README.md", "LICENSE"]` controls publish scope (excludes `src/`, `tests/`, `docs/`, `scripts/`); (5) add `prepublishOnly`: typecheck + test + build; (6) add `repository`, `author`, `license`, `keywords`, `homepage`, `bugs`; (7) write `README.md` with install instructions (MCP client config `env:`), required env vars, quick-start; (8) create `LICENSE` (MIT); (9) package NAME needs change — `wecom-mcp` is taken on npm (v1.0.2, different project). Pick new name with user (TBD: scoped `@user/wecom-mcp` or unique `wecom-mcp-server`/`wecom-work-mcp`/similar). Version: 0.1.0 (first publish).
- **Verify**: `bun run build` produces `dist/index.js` with `#!/usr/bin/env node` shebang; `node dist/index.js` starts the server (runs but blocks on stdin — that's correct for stdio MCP); `npm pack --dry-run` preview shows only intended files; README describes config in `claude_desktop_config.json` with `env:` block.

---

## Phase H — Discoverability Resources (bridge WeCom list-API gaps)

Motivation: three resource types (Drive space, Doc document, Doc form) have the same gap as approval templates — WeCom exposes no list API, so LLMs can't rediscover them across sessions. Solution reuses the T-D.9 pattern via a shared `src/util/resource-cache.ts` factory. Spec locked (commit TBD); 76 tools → 79, 5 resources → 8.

### T-H.0 — [x] refactor: extract generic ResourceCache factory

- **Status**: completed
- **Kind**: refactor
- **Spec anchors**: §2.9 Resource Cache
- **Files**: new `src/util/resource-cache.ts`, migrate `src/modules/approval/cache.ts` to thin facade over it, update imports, keep existing approval tests green
- **Change**: extract the 4 invariants (traversal guard, atomic rename, writeChain serialize, malformed-file tolerance) into one generic `createResourceCache<E>({corpId, cacheDir, filename})`. Approval `TemplateCache` becomes a typed wrapper (name/name_from_api/created_at/definition etc.) around the generic cache. NO behavior change; all 1288 existing unit tests must stay green.
- **Verify**: full test suite green pre/post refactor; new `tests/unit/util/resource-cache.test.ts` with matrix of invariant tests that approval cache currently has.

### T-H.1 — [x] feat: Drive space cache + `wecom-drive://spaces` resource

- **Status**: completed
- **Kind**: feature
- **Blocked-by**: T-H.0
- **Spec anchors**: §4.3 Drive → Resources + Tools (5)
- **Files**: new `src/modules/drive/cache.ts` (SpaceCache facade), `src/modules/drive/resources.ts` (add list resource), `src/modules/drive/tools/space-tools.ts` (write-through), `src/modules/drive/tools/permission-tools.ts` (dismiss auto-evict), `src/modules/drive/register.ts` (wire cache), + new cache/resource/eviction tests + evict tool (drive_evict_space_cache)
- **Change**: write-through on `drive_create_space` / `drive_get_space_info` / `drive_rename_space`; auto-evict on `drive_dismiss_space` success; new LLM-callable tool `drive_evict_space_cache` for cache-sync cases. Drive tool count 21 → 22.
- **Verify**: cache unit tests, resource registration, tool U1/U2/U3; live smoke against `s.ww1a4ab26cac30f5dd.776924943IxI` re-populates cache; dismiss reflects in cache.

### T-H.2 — [x] feat: Doc form cache + `wecom-doc://forms` resource

- **Status**: completed
- **Kind**: feature
- **Blocked-by**: T-H.0
- **Spec anchors**: §4.4 Doc → Resources + Form Tools (6)
- **Files**: extend `src/modules/doc/cache.ts` (or new file) for FormCache; `src/modules/doc/resources.ts` (new file if none); write-through in `doc_create_form` / `doc_modify_form (oper=1)` / `doc_get_form_info`; new tool `doc_evict_form_cache` (manual — forms have no delete API).
- **Change**: Doc form tool count 5 → 6.
- **Verify**: unit tests + smoke.

### T-H.3 — [x] feat: Doc document cache + `wecom-doc://documents` resource

- **Status**: completed
- **Kind**: feature
- **Blocked-by**: T-H.0, T-H.2 (share resources.ts file)
- **Spec anchors**: §4.4 Doc → Resources + Management Tools (6)
- **Files**: DocumentCache in `src/modules/doc/cache.ts`; write-through in `doc_create` / `doc_rename` / `doc_get_info`; auto-evict in `doc_delete`; new tool `doc_evict_document_cache` for cache-sync.
- **Change**: Doc management tool count 5 → 6.
- **Verify**: unit tests + smoke on a throwaway `doc_create` → `doc_rename` → `doc_delete` cycle.

### T-H.4 — [~] chore: republish as 0.2.0 with Phase H resources

- **Status**: in_progress
- **Kind**: feature
- **Blocked-by**: T-H.0, T-H.1, T-H.2, T-H.3
- **Files**: `package.json` version bump, `README.md` (doc new resources), `docs/tasks.md` finalize, changelog entry if adopted
- **Change**: `@qwang007/wecom-mcp@0.2.0` — adds Drive space / Doc document / Doc form caches + 3 evict tools. Breaking-ish (caller's `claude_desktop_config.json` works unchanged, but new tools + new resources surface).
- **Verify**: `bun run build`, `npm pack --dry-run`, publish, end-to-end smoke from Claude Code against new resources.

---

## Task Count Summary

| Phase | Tasks | Prerequisite |
|-------|-------|--------------|
| **A. Foundation** | 19 (T-A.1 .. T-A.19) | none |
| **B. Drive migration** | 29 (T-B.0 .. T-B.28) | Phase A |
| **C. Contact** | 6 (T-C.0 .. T-C.5) | Phase A |
| **D. Approval** | 9 (T-D.0 .. T-D.8) | Phase A |
| **E. Documents** | 51 (T-E.0 .. T-E.47 + T-E.48..T-E.50 cross-cutting audits) | Phase A |
| **F. Bootstrap** | 6 (T-F.1 .. T-F.6) | Phases B-E |
| **Total** | **120 tasks** | |

Phases B, C, D, E can run in parallel after Phase A completes. Phase F requires all of B-E.

---

## Execution Notes

1. **TDD-first**: every tool task writes unit tests FIRST (RED), implements (GREEN), simplifies, then reviews (per Standard Task Workflow above, aligned with Global CLAUDE.md Phase 4)
2. **Fixture capture**: for each tool, the first integration test run captures the live response into `tests/fixtures/<module>/<tool>.success.json` and commits it. Unit tests replay via `mock-fetch` Pattern 2
3. **Naming consistency**: every tool name uses module prefix `<module>_*`; every file uses kebab-case; every type uses PascalCase (§3.2)
4. **Acceptance gate per task**: the task's "Verify" step + reviewer clean MUST pass before moving on. Do not batch completions across tasks
5. **Task reporting**: when executing, update the task status in this file from pending → in_progress → completed. Completed tasks are immutable (see Status Tracking above)
6. **Blocked tasks**: if a task discovers a missing spec, STOP — surface the gap, update spec, then resume
7. **Ralph loop eligibility**: tasks requiring ≥ 5 homogeneous implementations with locked spec may be batched via ralph-loop (see Global CLAUDE.md). Drive migration (T-B.2 .. T-B.22) and the 45 Doc tools (T-E.2 .. T-E.46) are prime candidates after scaffolding tasks complete
