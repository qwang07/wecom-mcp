# wecom-mcp 多模块化与审批能力设计

- 日期：2026-04-08
- 状态：Draft（待用户评审）
- 作者：Quan Wang（协同 Claude）

## 1. 背景与目标

当前项目 `wecom-drive-mcp` 只围绕企业微信微盘（WeCom Drive）构建，包含 21 个 drive 工具、完整的 token 管理和真实 API 集成测试体系。用户希望把项目定位扩展为**面向 AI 的企业微信能力聚合 MCP Server**，把微盘降级为"众多能力之一"，首期新增**审批（OA Approval）**模块，并为未来扩展（文档、其它 OA 能力）预留清晰的多模块骨架。

### 目标

1. 将项目重命名为 `wecom-mcp`（package name、MCP server name、README 表述）
2. 将现有 drive 代码迁移到 `src/modules/drive/`，保持功能零回归
3. 新增 `src/modules/approval/` 审批模块，首期实现 6 个工具
4. 新增 `src/modules/contact/` 通讯录模块，首期实现 3 个只读工具（审批表单填写的前置依赖）
5. 所有工具统一加模块前缀：`drive_*` / `approval_*` / `contact_*`
6. `api/client.ts` 通用化，支持按模块注入不同 baseUrl
7. 测试目录按 `tests/unit` / `tests/integration` 分档，`bun test` 默认只跑 unit

### 非目标

- 不实现文档（Doc）模块
- 不修改 git 仓库目录名、remote URL
- 不引入 resources / prompts（首期聚焦 tools）
- 不引入持久化或缓存层
- 不做跨模块的 token 分离（复用同一个自建应用 secret）

## 2. 约束与决策

| # | 决策点 | 选择 | 理由 |
|---|---|---|---|
| D1 | token 管理 | 单 secret 复用 | MCP 非用户态应用，同一自建应用勾选 drive + approval + contact 权限即可；`token-manager.ts` 无需改动 |
| D2 | 工具命名 | 全模块前缀 | 命名空间清晰，未来新增模块零冲突；代价是现有 21 个 drive 工具名变更 |
| D3 | drive 代码去向 | 迁移到 `src/modules/drive/` | 与新模块对等，不做"drive 是主模块"的隐式假设 |
| D4 | `api/client.ts` baseUrl | 必填参数（无默认值） | 强制每个调用点显式声明，未来加模块零决策成本 |
| D5 | apply_data 动态字段 schema | 常用 7 种控件 discriminated union + 其它 passthrough | 平衡类型安全与实现成本，README 标注 v0.2 覆盖范围 |
| D6 | `approval_create_template` 测试 | 离线 schema 测试（fetch mock） | 模板是组织级持久资源，WeCom 无删除 API，真实测试会污染后台 |
| D7 | `approval_update_template` 测试 | 真实 API，复用 `TEST_APPROVAL_TEMPLATE_ID` | 用户手工准备一个 `[MCP-TEST]` 模板，测试只改它的 name |
| D8 | `approval_apply_event` 测试 | 真实 API，自我闭环 | 用 `TEST_USERID` 作 creator + approver，提交单据只到自己收件箱 |
| D9 | contact 模块 scope | 最小集 3 工具（list_department / list_department_users / get_user） | 覆盖"找人填审批人/抄送"的真实需求，不做客户端姓名搜索 |
| D10 | 模板获取方式 | 无状态，LLM 用前拉 `get_template_detail` | MCP server 零状态哲学；WeCom 调用配额宽松；后台改动立即生效 |
| D11 | resources / prompts | 首期不做 | 聚焦工具实现，未来按需扩展 |
| D12 | 测试目录分档 | `tests/unit` + `tests/integration` | 离线开发可跑 unit，CI 可分阶段 |
| D13 | 执行策略 | 11 个顺序 commit（方案 1） | 每步独立可验证，出错回滚范围小 |

## 3. 架构

### 3.1 目标目录

```
src/
  auth/
    token-manager.ts              # 不动
  config.ts                        # 不动
  errors.ts                        # 不动
  api/
    client.ts                      # 改：createClient(tm, { baseUrl })
    types.ts                       # 只保留 WeComBaseResponse 等通用类型
  modules/
    drive/
      api/
        space.ts
        file.ts
        permission.ts
        types.ts                   # drive 专属类型（原 src/api/types.ts 的 drive 部分）
      tools/
        space-tools.ts
        file-tools.ts
        permission-tools.ts
      resources.ts                 # 原 src/resources/drive-resources.ts
      prompts.ts                   # 原 src/prompts/drive-prompts.ts
      register.ts                  # 新：registerDrive(server, tokenManager)
    approval/
      api/
        client.ts                  # createApiClient(tm, { baseUrl: '.../cgi-bin/oa' })
        types.ts                   # zod schema + TS 类型
        approval.ts                # applyEvent / getApprovalDetail / getApprovalInfo
        template.ts                # getTemplateDetail / createTemplate / updateTemplate
      tools/
        approval-tools.ts          # 审批单 3 个工具
        template-tools.ts          # 模板 3 个工具
      register.ts
    contact/
      api/
        client.ts                  # createApiClient(tm, { baseUrl: '.../cgi-bin' })
        types.ts
        department.ts              # listDepartment
        user.ts                    # listDepartmentUsers / getUser
      tools/
        contact-tools.ts
      register.ts
  index.ts                         # 构造 tokenManager + 3 个 register 调用
tests/
  unit/
    modules/
      approval/
        apply-data-schema.test.ts
        create-template.test.ts    # fetch mock
  integration/
    modules/
      drive/                       # 来自原 tests/api + tests/tools
      approval/
      contact/
```

### 3.2 关键模块边界

- **`src/auth/` 与 `src/api/client.ts` 是模块间唯一共享点**。模块之间不互相 import。
- **每个模块的 `register.ts` 是对外唯一入口**。`src/index.ts` 只认识三个 register 函数，不再逐个 import tool 文件。
- **API 函数不感知 MCP**。`api/*.ts` 里的函数签名是 `(client, req) => Promise<response>`，单测可以脱离 MCP server 直接构造。
- **`tokenManager` 单例**，在 `index.ts` 构造后传给三个 register；drive / approval / contact 各自构造独立的 `ApiClient`，但共享同一个 tokenManager——token 失效在任一模块触发后，另外两个模块下次调用自动感知。

### 3.3 `api/client.ts` 改造

```ts
export interface ApiClientOptions {
  baseUrl: string;  // 必填
}

export function createApiClient(
  tokenManager: TokenManager,
  options: ApiClientOptions,
  fetchFn: HttpFetchFn = globalThis.fetch,
): ApiClient
```

`doPost` 内部 `${BASE_URL}/${endpoint}` → `${options.baseUrl}/${endpoint}`。其它逻辑（token 注入、errcode → `WeComApiError` 映射、42001 自动 invalidate + 单次重试）一行不动。

三个模块的 baseUrl：
- drive：`https://qyapi.weixin.qq.com/cgi-bin/wedrive`
- approval：`https://qyapi.weixin.qq.com/cgi-bin/oa`
- contact：`https://qyapi.weixin.qq.com/cgi-bin`

`endpoint` 参数支持多级路径（如 `"approval/create_template"`），`doPost` 的字符串拼接天然兼容。

### 3.4 token 生命周期（无改动说明）

当前 `token-manager.ts` 已实现正确模式，本次**不动**：
- 内存缓存 `cachedToken` + `expiresAt`，`SAFETY_MARGIN_MS = 5min`
- 惰性刷新（lazy）：每次 `getToken()` 比较 `Date.now() < expiresAt`，过期才刷
- 并发去重：`pendingRefresh` 保证同一时刻只发一次 `/gettoken`
- `invalidate()` 供 client 在 42001 时强制下一次重新刷新

**为什么不用定时器**：MCP stdio 是单进程，进程生命周期由客户端决定；定时器会阻止 Bun event loop 静息退出，且"空闲时主动刷新"对工具型场景毫无价值。惰性检查天然处理系统休眠后时间跳变。

## 4. 模块详细设计

### 4.1 drive 模块

**迁移清单**（全部 `git mv`）：

| 旧路径 | 新路径 |
|---|---|
| `src/api/space.ts` | `src/modules/drive/api/space.ts` |
| `src/api/file.ts` | `src/modules/drive/api/file.ts` |
| `src/api/permission.ts` | `src/modules/drive/api/permission.ts` |
| `src/api/types.ts` 的 drive 部分 | `src/modules/drive/api/types.ts` |
| `src/tools/space-tools.ts` | `src/modules/drive/tools/space-tools.ts` |
| `src/tools/file-tools.ts` | `src/modules/drive/tools/file-tools.ts` |
| `src/tools/permission-tools.ts` | `src/modules/drive/tools/permission-tools.ts` |
| `src/resources/drive-resources.ts` | `src/modules/drive/resources.ts` |
| `src/prompts/drive-prompts.ts` | `src/modules/drive/prompts.ts` |
| `tests/api/*` | `tests/integration/modules/drive/api/*` |
| `tests/tools/*` | `tests/integration/modules/drive/tools/*` |

**新增**：`src/modules/drive/register.ts`，导出 `registerDrive(server, tokenManager)`，内部构造 drive client 后注册所有 tools/resources/prompts。

**工具重命名（D2）**：所有现有 drive 工具名加 `drive_` 前缀。具体映射在实施阶段（commit 4）逐条列出。

### 4.2 approval 模块

#### 4.2.1 API 层

**`api/types.ts`** 核心类型：

- `ApplyEventRequest` — 提交审批
  - `creator_userid`: string
  - `template_id`: string
  - `use_template_approver`: 0 | 1
  - `approver[]`: `{ attr: 1|2, userid: string[] }`
  - `notifyer[]`: string[]
  - `notify_type`: 1 | 2
  - `apply_data`: `{ contents: ControlValue[] }`
  - `summary_list`: `{ summary_info: LangText[] }[]`
- `ControlValue` — **discriminated union on `control` field**，首期覆盖：
  - `Text`, `Textarea`, `Number`, `Date`, `Selector`, `Money`, `Contact`
  - 其它控件（`File`, `Table`, `Attendance`, `Vacation`, `Location`, ...）走 `z.object({ control: z.string(), id: z.string(), value: z.passthrough() })`
- `ApprovalDetail` — 返回的审批单完整信息
  - `sp_no`, `sp_status`, `template_id`, `apply_time`, `apply_user_info`, `sp_record[]`, `notifyer[]`, `apply_data`, `comments[]`
- `TemplateDetail`
  - `template_names[]`: LangText[]
  - `template_content`: `{ controls: ControlDefinition[] }`
- `CreateTemplateRequest` — 结构与 TemplateDetail 对称
- `UpdateTemplateRequest` — CreateTemplateRequest + `template_id`
- `GetApprovalInfoRequest`
  - `starttime`, `endtime`: string（unix timestamp）
  - `cursor?`, `size?`
  - `filters?`: `{ key, value }[]`

**`api/approval.ts`**：

```ts
applyEvent(client, req: ApplyEventRequest): Promise<{ sp_no: string }>
getApprovalDetail(client, { sp_no: string }): Promise<{ info: ApprovalDetail }>
getApprovalInfo(client, req: GetApprovalInfoRequest): Promise<{ sp_no_list: string[]; next_cursor?: number }>
```

**`api/template.ts`**：

```ts
getTemplateDetail(client, { template_id: string }): Promise<TemplateDetail>
createTemplate(client, req: CreateTemplateRequest): Promise<{ template_id: string }>
updateTemplate(client, req: UpdateTemplateRequest): Promise<void>
```

#### 4.2.2 Tools 层

| 工具名 | endpoint（相对 `/cgi-bin/oa`） | 说明 |
|---|---|---|
| `approval_apply_event` | `applyevent` | 提交审批单 |
| `approval_get_detail` | `getapprovaldetail` | 查询审批单详情 |
| `approval_get_info` | `getapprovalinfo` | 按时间范围拉审批单号列表 |
| `approval_get_template_detail` | `gettemplatedetail` | 查询模板定义 |
| `approval_create_template` | `approval/create_template` | 创建模板 |
| `approval_update_template` | `approval/update_template` | 更新模板 |

`approval_apply_event` 的 tool description 显式提示 LLM："调用前必须先通过 `approval_get_template_detail` 获取模板结构，再按 `controls[]` 的定义构造 `apply_data.contents`。"

Tool handler 返回纯 JSON 文本：
```ts
return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
```

错误处理依赖 `createApiClient` 抛出的 `WeComApiError`——MCP SDK tool 包装层自动转成 error response，不在 handler 里 try/catch。

### 4.3 contact 模块

#### 4.3.1 API 层

**`api/department.ts`**：
```ts
listDepartment(client, { id?: number }): Promise<{ department: Department[] }>
// WeCom endpoint: department/list
```

**`api/user.ts`**：
```ts
listDepartmentUsers(client, { department_id: number; fetch_child?: 0|1 }):
  Promise<{ userlist: { userid: string; name: string; department: number[] }[] }>
// WeCom endpoint: user/simplelist

getUser(client, { userid: string }): Promise<UserDetail>
// WeCom endpoint: user/get
```

#### 4.3.2 Tools 层

| 工具名 | endpoint | 说明 |
|---|---|---|
| `contact_list_department` | `department/list` | 列出部门（可指定父部门 id） |
| `contact_list_department_users` | `user/simplelist` | 按部门拉成员列表 |
| `contact_get_user` | `user/get` | 按 userid 获取用户详情 |

全部只读，无副作用。

## 5. 测试策略

### 5.1 环境变量

```
# 生产运行
WECOM_CORP_ID=...
WECOM_CORP_SECRET=...              # 同一自建应用，需勾选 drive + approval + contact 权限

# 集成测试 fixture
TEST_USERID=...                    # 开发者本人 userid，作 creator 和 approver
TEST_APPROVAL_TEMPLATE_ID=...      # 手工在企业微信后台创建的 [MCP-TEST] 模板 id
TEST_DEPARTMENT_ID=1               # 通讯录测试基点，默认根部门
```

`WECOM_ADMIN_USERID` 已在 2026-03-05 的 API deprecate 中移除，不重新引入。

### 5.2 分层

| 层 | 目录 | 覆盖对象 |
|---|---|---|
| unit | `tests/unit/` | zod schema 边界（apply_data discriminated union）、fetch mock 构造的请求体校验、`approval_create_template` 的完整行为 |
| integration | `tests/integration/` | drive 原 21 工具 + approval 其余 5 工具 + contact 3 工具 |

### 5.3 测试矩阵

| 工具 | 层 | 策略 |
|---|---|---|
| drive_* (21 个) | integration | 原有测试迁移路径即可 |
| approval_get_template_detail | integration | 读 `TEST_APPROVAL_TEMPLATE_ID`，断言 controls 非空 |
| approval_get_info | integration | 近 7 天时间窗，允许返回空数组 |
| approval_get_detail | integration | 在自己 suite 的 `beforeAll` 先调 `applyEvent` 拿 sp_no，再查（self-contained，顺序无关） |
| approval_apply_event | integration | `creator = approver = TEST_USERID`，最小表单，单据只进自己收件箱，不清理 |
| approval_update_template | integration | 修改 `TEST_APPROVAL_TEMPLATE_ID` 的 name 加 timestamp 后缀 |
| approval_create_template | unit | fetch mock，绝不真实调用 |
| contact_list_department | integration | 根部门展开 |
| contact_list_department_users | integration | `TEST_DEPARTMENT_ID` 拉成员，断言能找到 `TEST_USERID` |
| contact_get_user | integration | `userid = TEST_USERID`，断言返回 name 非空 |

### 5.4 package.json scripts

```json
{
  "scripts": {
    "test": "bun test tests/unit",
    "test:integration": "bun test tests/integration",
    "test:all": "bun test",
    "typecheck": "bun run tsc --noEmit"
  }
}
```

## 6. 执行顺序（11 个 commit）

每个 commit 独立可验证，闸门：`bun run typecheck && bun test:all`。

1. `chore: rename to wecom-mcp` — package.json 三处 + `src/index.ts` MCP server name + README
2. `refactor(api): parameterize client baseUrl` — `ApiClientOptions { baseUrl }` 必填
3. `refactor: move drive code to modules/drive` — `git mv` + `registerDrive` + tests 路径迁移
4. `refactor(tools): prefix drive tool names with drive_` — 21 个 tool 名加前缀（破坏性，独立 commit）
5. `test: split unit / integration test dirs` — 目录拆分 + package.json scripts
6. `feat(contact): add contact module with 3 read-only tools` — TDD：types → api → tools → register → integration tests
7. `feat(approval): add types and schema for approval module` — zod discriminated union + unit tests
8. `feat(approval): implement read-only tools` — `get_template_detail` / `get_info` / `get_detail`
9. `feat(approval): implement apply_event tool` — 依赖 contact 模块理解 userid，integration 自闭环
10. `feat(approval): implement template create/update tools` — create 仅 unit (mock)，update 走 integration
11. `docs: update CLAUDE.md and README for multi-module layout`

## 7. 验证

- `bun run typecheck` 通过
- `bun test` 通过（unit）
- `bun test:integration` 通过（需要 `.env` 配置齐全）
- `bun run start` 启动 MCP server，stdio 握手成功
- 用 MCP Inspector 或 Claude Desktop 接入后确认工具列表：21 个 drive_* + 6 个 approval_* + 3 个 contact_*
- 端到端手测：
  - `contact_list_department` 返回部门树
  - `contact_get_user(TEST_USERID)` 返回开发者信息
  - `approval_get_template_detail(TEST_APPROVAL_TEMPLATE_ID)` 返回模板 controls
  - `approval_apply_event` 用上一步的 schema 提交一条单据 → `approval_get_detail(sp_no)` 查到刚才提交的

## 8. 风险与规避

| 风险 | 规避 |
|---|---|
| 自建应用未勾选"审批"或"通讯录"权限 | 首次启动或 integration 测试时，第一个 42001/权限相关 errcode 会被 `WeComApiError` 抛出并在错误信息里提示配置项 |
| LLM 忘记先调 `approval_get_template_detail` | tool description 显式前置提示；未来可让 `apply_event` 实现内部自动拉一次模板做服务端校验 |
| apply_data 的 passthrough 控件导致运行时 WeCom 报错 | README 明示 v0.2 的 7 种强类型控件清单，其它控件用户需自行按 WeCom 文档构造；错误会被 `WeComApiError` 原样抛出 |
| 测试留下的"审批中"单据堆积 | 提交人=审批人=TEST_USERID，只进开发者自己收件箱，定期批量驳回 |
| drive 工具名加前缀破坏已接入 client | 独立 commit 4 可单独 revert；README 升级说明列出完整重命名表 |

## 9. 未来扩展（不在本次范围）

- Doc 模块（企业微信文档）
- Approval 模块补齐剩余控件类型的 strong schema
- Resources：暴露"常用审批模板"、"常用部门"为 MCP resource
- Prompts：提交请假 / 报销 / 采购等常见场景的 prompt 模板
- CI 集成：unit 强制、integration 可选（需要 secrets 注入）
