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
- 提交格式：`type(scope): description`（feat/fix/refactor/test/docs/chore）

## 命名规则
- Tool：按模块下实体结构择一，优先级从具体到一般：
  - `<module>_<entity>_<action>` — 模块下有明确子实体（drive.space/file, doc.smartsheet）：`drive_space_create`、`doc_smartsheet_add_records`、`doc_smartsheet_content_priv_get`
  - `<module>_<action>` — 操作对象即模块自身：`doc_create`、`doc_rename`、`doc_delete`、`doc_share`
  - `<module>_<action>_<target>` — 单层模块 + WeCom API 动词对齐：`contact_get_user`、`approval_create_template`、`doc_get_form_info`、`doc_set_member`、`doc_upload_image`
- 选用原则：优先对齐 WeCom 官方端点的动词/名词结构，避免为规则整齐而硬拗
- 模块前缀：`contact_`、`approval_`、`drive_`、`doc_`
- API 函数：camelCase — 如 `createDoc`、`getApprovalDetail`
- 类型：PascalCase — 如 `SpaceCreateRequest`
- 文件：kebab-case — 如 `space-tools.ts`
- 工厂函数：`create<Name>`，注册函数：`register<Module>`
- 详见 [specs.md §3](docs/specs.md#§3-conventions)

## 目录结构（目标态）
```
src/
  index.ts, config.ts, errors.ts
  auth/token-manager.ts
  api/client.ts, types.ts
  modules/
    contact/   — 3 tools（readOnly）
    approval/  — 6 tools
    drive/     — 21 tools + 3 resources + 3 prompts
    doc/       — 45 tools
tests/
  unit/        — schema 验证、fetch mock
  integration/ — 真实 WeCom API 调用
```
- 每模块结构：`api/`（类型+API函数）、`tools/`（MCP注册）、`register.ts`（入口）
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
| Approval | `/cgi-bin/oa` | 6 | Done |
| Drive | `/cgi-bin/wedrive` | 21 | Done |
| Doc | `/cgi-bin/wedoc` | 45 | New |

- 各模块完整工具列表和接口定义见 [specs.md §4](docs/specs.md#§4-module-specifications)
- 测试策略见 [specs.md §5](docs/specs.md#§5-testing-strategy)
