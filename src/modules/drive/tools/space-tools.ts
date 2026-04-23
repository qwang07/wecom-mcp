import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SpaceApi } from "../api/space";
import type { SpaceCache } from "../cache";
import { wrapToolHandler } from "../../../errors";
import { AuthInfoSchema } from "../../../schemas/auth";
import {
  AUTH_ALLOWED_SPACE_CREATE,
  validateAuthValue,
} from "../../../util/validators";

/**
 * Cache writes are best-effort. WeCom API already succeeded when we reach
 * them; if the local cache can't be updated (disk full, perms, etc.) we
 * MUST NOT bubble the error up — the LLM would retry and create duplicates.
 * Log to stderr so MCP stdio transport on stdout stays clean.
 */
async function safeCacheWrite(
  label: string,
  spaceid: string,
  write: () => Promise<void>,
): Promise<void> {
  try {
    await write();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(
      `[drive-cache] WARN: ${label} failed for spaceid=${spaceid}: ${msg}. Cache may be stale; API call itself succeeded.`,
    );
  }
}

export function registerSpaceTools(
  server: McpServer,
  api: SpaceApi,
  cache: SpaceCache,
  adminUserid?: string,
): void {
  server.registerTool(
    "drive_create_space",
    {
      description:
        "Create a new WeCom Drive space. The configured admin user is auto-added as space admin (type=1, auth=7). On success the returned spaceid is cached locally and becomes enumerable via the wecom-drive://spaces MCP resource — LLMs in future sessions can discover this space without the user repeating its id.",
      inputSchema: {
        space_name: z.string().min(1).describe("Space name"),
        auth_info: z
          .array(AuthInfoSchema)
          .optional()
          .describe(
            "Initial space members. type 1=user (userid), 2=department (departmentid). auth: 1=download, 4=preview (Pro only), 7=admin (max 3, member only)",
          ),
        space_sub_type: z
          .literal(0)
          .optional()
          .describe("0 = standard (currently the only supported value)"),
      },
    },
    wrapToolHandler(async (args) => {
      if (args.auth_info) {
        for (const entry of args.auth_info) {
          validateAuthValue(entry.auth, AUTH_ALLOWED_SPACE_CREATE, "drive_create_space");
        }
      }
      const authInfo = [...(args.auth_info ?? [])];
      if (adminUserid && !authInfo.some((a) => a.userid === adminUserid)) {
        authInfo.push({ type: 1, userid: adminUserid, auth: 7 });
      }
      const res = await api.create({
        space_name: args.space_name,
        auth_info: authInfo.length > 0 ? authInfo : undefined,
        space_sub_type: args.space_sub_type,
      });
      await safeCacheWrite("recordCreate", res.spaceid, () =>
        cache.recordCreate({
          spaceid: res.spaceid,
          space_name: args.space_name,
        }),
      );
      return res;
    }),
  );

  server.registerTool(
    "drive_get_space_info",
    {
      description:
        "Get WeCom Drive space info via the new_space_info endpoint. Returns members, permissions, and the full secure_setting object. Write-through: the fetched snapshot is cached under wecom-drive://spaces/{spaceid} for cross-session reuse.",
      inputSchema: {
        spaceid: z.string().describe("Space ID"),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    wrapToolHandler(async (args) => {
      const res = await api.info(args);
      const name = (res as { space_info?: { space_name?: string } }).space_info?.space_name;
      await safeCacheWrite("recordFetch", args.spaceid, () =>
        cache.recordFetch({
          spaceid: args.spaceid,
          ...(name !== undefined && { space_name: name }),
          snapshot: res,
        }),
      );
      return res;
    }),
  );

  server.registerTool(
    "drive_rename_space",
    {
      description:
        "Rename a WeCom Drive space. The cached space_name at wecom-drive://spaces/{spaceid} is refreshed on success.",
      inputSchema: {
        spaceid: z.string().describe("Space ID"),
        space_name: z.string().min(1).describe("New space name"),
      },
    },
    wrapToolHandler(
      async (args) => {
        const res = await api.rename(args);
        await safeCacheWrite("recordUpdate", args.spaceid, () =>
          cache.recordUpdate({
            spaceid: args.spaceid,
            space_name: args.space_name,
          }),
        );
        return res;
      },
      (_result, args) => `Space ${args.spaceid} renamed to "${args.space_name}"`,
    ),
  );

  server.registerTool(
    "drive_dismiss_space",
    {
      description:
        "Delete/dismiss a WeCom Drive space. Irreversible — all files and membership data are removed. On success the cached entry is auto-evicted (server really deleted it).",
      inputSchema: {
        spaceid: z.string().describe("Space ID to dismiss"),
      },
      annotations: {
        destructiveHint: true,
      },
    },
    wrapToolHandler(
      async (args) => {
        const res = await api.dismiss(args);
        // Auto-evict on successful dismiss — unlike approval templates,
        // drive DOES have a real delete API, so cache + server stay in sync.
        await safeCacheWrite("evict", args.spaceid, async () => {
          await cache.evict(args.spaceid);
        });
        return res;
      },
      (_result, args) => `Space ${args.spaceid} dismissed successfully`,
    ),
  );

  server.registerTool(
    "drive_evict_space_cache",
    {
      description:
        "Remove a single Drive space entry from the LOCAL MCP cache (wecom-drive://spaces resource). Use only when the cache is out of sync — e.g. a space was dismissed outside this MCP instance, or you want to hide a stale entry. LOCAL-ONLY: this does NOT touch the WeCom server and does NOT call any WeCom endpoint. drive_dismiss_space already auto-evicts on success, so you only need this for cache-sync cases. Returns {existed: true} if a cached entry was removed, {existed: false} otherwise (idempotent).",
      inputSchema: {
        spaceid: z
          .string()
          .min(1)
          .describe("Space ID to remove from the local cache."),
      },
      annotations: { destructiveHint: true },
    },
    wrapToolHandler(async (args) => {
      const existed = await cache.evict(args.spaceid);
      return { existed };
    }),
  );
}
