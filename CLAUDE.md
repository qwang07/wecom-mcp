# WeCom Drive MCP Server

## 技术栈
- Runtime: Bun
- Language: TypeScript (strict)
- MCP SDK: `@modelcontextprotocol/sdk`
- Schema: zod
- Transport: StdioServerTransport

## 项目规范
- 函数式风格：纯函数、DI、组合优于继承
- TDD：RED → GREEN → REFACTOR
- 测试文件放 `tests/`，镜像 `src/` 结构
- 禁止 `any` 类型逃逸
- 提交格式：`type(scope): description`

## 目录结构
- `src/auth/` — token 管理
- `src/api/` — WeCom API 客户端和类型
- `src/tools/` — MCP tool 注册
- `src/resources/` — MCP resource 注册
- `src/prompts/` — MCP prompt 模板
- `tests/` — 测试文件

## 常用命令
- `bun test` — 运行测试
- `bun run typecheck` — 类型检查
- `bun run start` — 启动 MCP server
