# @qwang007/wecom-mcp

WeCom (企业微信) MCP server. Exposes 76 WeCom tools and 5 MCP resources for use with [Claude Desktop](https://claude.ai/download), [Claude Code](https://claude.com/claude-code), or any other MCP client.

| Module | Tools | Highlights |
|---|---|---|
| Contact | 3 | List departments, list/get users (privacy-stripped) |
| Approval | 7 | Templates (CRUD + local cache eviction), apply/get/list approval instances. Auto-caches templates in MCP Resources for cross-session discovery |
| Drive | 21 | Spaces + files + ACL + permissions; watermark / share-link controls |
| Doc | 45 | Documents, smartsheet (sheets/views/fields/records/field_groups/content_priv), forms, permissions, image upload |

Plus **5 MCP Resources**:
- `wecom-drive://spaces/{spaceid}` / `…/files/{fatherid}` / `wecom-drive://files/{fileid}`
- `wecom-approval://templates` / `wecom-approval://templates/{template_id}` (cached locally — no `list_templates` API in WeCom)

## Install

The server is distributed via npm and runs in any MCP client. Add it to your client config — no `git clone` needed.

### Claude Desktop / Claude Code

Edit `claude_desktop_config.json` (Mac: `~/Library/Application Support/Claude/claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "wecom": {
      "command": "npx",
      "args": ["-y", "@qwang007/wecom-mcp"],
      "env": {
        "WECOM_CORP_ID": "ww1234567890abcdef",
        "WECOM_CORP_SECRET": "your-self-built-app-secret",
        "WECOM_ADMIN_USERID": "your_admin_userid"
      }
    }
  }
}
```

Or with Bun:

```json
{
  "mcpServers": {
    "wecom": {
      "command": "bunx",
      "args": ["-y", "@qwang007/wecom-mcp"],
      "env": { /* same as above */ }
    }
  }
}
```

Restart your MCP client. The 76 tools + 5 resources will be available immediately.

## Required environment variables

| Variable | Required | How to get |
|---|---|---|
| `WECOM_CORP_ID` | yes | 企微管理后台 → 我的企业 → 企业信息 → 企业 ID (18 chars, starts with `ww`) |
| `WECOM_CORP_SECRET` | yes | 应用管理 → 你的自建应用 → Secret |
| `WECOM_ADMIN_USERID` | needed for Drive + most Doc tools | 通讯录 → 你的账号 → userid（不是姓名） |

The corp must add your machine's outbound IP to the app's **企业可信IP** list, or all API calls fail with `60020: not allow to access from your ip`.

## App permissions

Your self-built app needs these scopes enabled:

- 通讯录 → 查看
- 应用管理 → 微盘管理 (for Drive module)
- 办公 → 审批 接口读写 (for Approval module)
- 办公 → 文档 应用管理文档 (for Doc module)

## Approval template registry (MCP Resources)

WeCom has no `list_templates` API. To bridge that gap, this server caches templates created/fetched/updated through the MCP into:

```
~/.wecom-mcp/<corp_id>/approval-templates.json
```

The cache is per-corp, atomically written, exposed via two MCP resources:

- `wecom-approval://templates` — list of cached entries
- `wecom-approval://templates/{template_id}` — single entry with full definition

To remove an entry after deleting a template via the WeCom admin UI, call the `approval_evict_template_cache` tool — the LLM can do this conversationally.

## Local development

```bash
git clone <this-repo>
cd wecom-mcp
bun install
cp .env.example .env  # fill in the three required vars
bun run start         # stdio MCP server
bun test              # 1288 unit tests
bun run test:integration  # 10 smoke tests (no live API)
bun run typecheck
```

Live API smoke (requires `.env` + IP whitelist):
- `bun run scripts/check-token.ts` — verify connectivity
- `bun run scripts/live-smoke.ts` — Contact module read-only sweep
- `bun run scripts/cache-template.ts <template_id>` — seed approval cache from existing WeCom template
- `bun run scripts/uncache-template.ts <template_id>` — remove from cache

## License

MIT — see [LICENSE](./LICENSE).
