# WeCom MCP Server

> 完整系统规范见 [docs/specs.md](docs/specs.md)

## 技术栈
- Runtime: Bun
- Language: TypeScript (strict)
- MCP SDK: `@modelcontextprotocol/sdk`
- Schema: zod
- Transport: StdioServerTransport
- 零额外运行时依赖

## 核心约定
- 纯函数式：工厂函数 + DI，唯一的 class 是 `WeComApiError`
- 模块隔离：模块间不互相 import，共享仅 `src/auth/` 和 `src/api/client.ts`
- 禁止 `any` 类型逃逸
- Request/Response 字段名与 WeCom API 完全一致（snake_case）
- 所有 tool handler 必须用 `wrapToolHandler` 包装
- Near-zero state：除 token cache 外，仅 approval template registry 一个持久化例外（`~/.wecom-mcp/<corp>/approval-templates.json`），理由见 spec §4.2
- 提交格式：`type(scope): description`（feat/fix/refactor/test/docs/chore）

## 命名规则
- Tool：**verb-first** 统一形式 `<module>_[<sub-module>_]<verb>_[<target>]`
  - `<module>_<verb>` — 操作对象即模块自身（无需 target）：`doc_create`, `doc_rename`, `doc_delete`, `doc_share`
  - `<module>_<verb>_<target>` — 单层模块：`contact_get_user`, `approval_create_template`, `doc_get_form_info`, `doc_set_member`, `doc_upload_image`, `drive_create_space`, `drive_upload_file`, `drive_get_file_permission`
  - `<module>_<sub-module>_<verb>_<target>` — 有子模块：`doc_smartsheet_add_records`, `doc_smartsheet_get_content_priv`, `doc_smartsheet_update_content_priv_rule_members`
- 约定：
  - 信息查询统一用 `get_` 前缀（如 `drive_get_space_info`，非 `drive_space_info`）
  - 列表查询结果复数（如 `drive_list_files`，非 `drive_list_file`）
  - `*_setting` 类用 `update_` 前缀（如 `drive_update_space_setting`，非 `drive_space_setting`）
- 模块前缀：`contact_`、`approval_`、`drive_`、`doc_`
- API 函数：camelCase — 如 `createDoc`、`getApprovalDetail`
- 类型：PascalCase — 如 `SpaceCreateRequest`
- 文件：kebab-case — 如 `space-tools.ts`
- 工厂函数：`create<Name>`，注册函数：`register<Module>`
- 详见 [specs.md §3](docs/specs.md#§3-conventions)

## 目录结构
```
src/
  index.ts, config.ts, errors.ts
  auth/     — token-manager.ts
  api/      — client.ts, types.ts
  schemas/  — approval, auth, common, doc, drive, form, smartsheet (共享 zod)
  util/     — batch, http, pagination, privacy, time, validators
  modules/
    contact/   — 3 tools（readOnly）
    approval/  — 7 tools (incl. local cache management)
    drive/     — 22 tools + 4 resources（`wecom-drive://spaces` 列表 + 3 live）+ 3 prompts
    doc/       — 47 tools（management/content/smartsheet/form/permission/image）+ 2 resources（`wecom-doc://documents` / `://forms` 本地列表）
tests/
  unit/        — schema 验证、fetch mock（1353 tests）
  integration/ — 真实 WeCom API 调用（手动 + 凭据）
.claude-plugin/marketplace.json          — 市场目录（Claude Code）
.agents/plugins/marketplace.json         — 市场目录（Codex；优先级高于 .claude-plugin/，故须自包含）
plugins/wecom/.claude-plugin/plugin.json — Claude Code 清单（userConfig 提示凭据，secret 入钥匙串）
plugins/wecom/.codex-plugin/plugin.json  — Codex 清单（env_vars 转发宿主环境变量）
```
- 两套清单不是重复：两端的凭据传递机制不同（`${user_config.*}` vs `env_vars`），
  且 Codex 的 stdio 配置是 `deny_unknown_fields`，塞不进一个文件。
  各端都优先读自己的路径，互不干扰。
- 发版时版本号需同步 6 处：package.json、`src/config.ts` 的 `SERVER_VERSION`、
  两份 plugin.json（`version` + `args` 里 pin 的 npm 版本）、两份 marketplace 条目 `version`。
  `tests/unit/config.test.ts` 与 `tests/unit/plugin-manifests.test.ts` 会守护漂移。
- 一个市场可挂多个插件（`plugins` 是数组）；新增插件时两份 marketplace 都要加条目。
- 每模块结构：`api/`（类型+API函数）、`tools/`（MCP注册）、`register.ts`（入口）
- 共享 schema/util 跨模块复用，模块间仍不互相 import
- 详见 [specs.md §2.2](docs/specs.md#§22-directory-structure)

## 常用命令
- `bun run test` — 单元测试（tests/unit/）
- `bun run test:integration` — 集成测试
- `bun run test:all` — 全部测试
- `bun run typecheck` — 类型检查
- `bun run start` — 启动 MCP server

## 模块概览

| 模块 | Base URL | Tools | 状态 |
|------|----------|-------|------|
| Contact | `/cgi-bin` | 3 | Done |
| Approval | `/cgi-bin/oa` | 7 | Done |
| Drive | `/cgi-bin/wedrive` | 22 | Done |
| Doc | `/cgi-bin/wedoc` | 47 | Done |
| **合计** | | **79** | |

- 各模块完整工具列表和接口定义见 [specs.md §4](docs/specs.md#§4-module-specifications)
- 测试策略见 [specs.md §5](docs/specs.md#§5-testing-strategy)
