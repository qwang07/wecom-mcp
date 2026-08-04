/**
 * Guards this repo's plugin manifests against version drift.
 *
 * The catalog that lists this plugin lives in qwang07/plugins and pulls
 * `plugins/wecom` in by git-subdir. It deliberately pins no version, so the
 * manifests here are the sole authority on which server version a user gets:
 * package.json, src/config.ts (SERVER_VERSION, covered by config.test.ts),
 * and the two plugin.json files below — which also pin the npm version inside
 * `args`, so bumping package.json alone would ship plugins that install the
 * OLD server.
 *
 * Claude Code and Codex deliberately diverge on credential passing — Claude
 * Code substitutes `${user_config.*}` from its prompt-at-enable flow, Codex
 * forwards named variables from the host environment via `env_vars` (its stdio
 * config is `deny_unknown_fields`, so the two shapes cannot share one file).
 * These tests pin that difference so a well-meaning "unify the manifests"
 * edit fails loudly.
 */
import { describe, test, expect } from "bun:test";
import pkg from "../../package.json";
import claudePlugin from "../../plugins/wecom/.claude-plugin/plugin.json";
import codexPlugin from "../../plugins/wecom/.codex-plugin/plugin.json";

const NPM_PACKAGE = "@qwang007/wecom-mcp";

describe("plugin manifests", () => {
  test("both manifests name the same plugin", () => {
    // The catalog installs this as `wecom@qwang07`; the name here must match
    // the catalog's plugin entry name in qwang07/plugins.
    expect(claudePlugin.name).toBe("wecom");
    expect(codexPlugin.name).toBe("wecom");
  });

  test("every manifest version matches package.json", () => {
    expect(claudePlugin.version).toBe(pkg.version);
    expect(codexPlugin.version).toBe(pkg.version);
  });

  test("both manifests pin the npm package at the current version", () => {
    const expected = ["-y", `${NPM_PACKAGE}@${pkg.version}`];
    expect(claudePlugin.mcpServers.wecom.args).toEqual(expected);
    expect(codexPlugin.mcpServers.wecom.args).toEqual(expected);
    expect(claudePlugin.mcpServers.wecom.command).toBe("npx");
    expect(codexPlugin.mcpServers.wecom.command).toBe("npx");
  });

  test("Claude Code manifest wires every userConfig key into env", () => {
    const declared = Object.keys(claudePlugin.userConfig);
    expect(declared).toEqual(["corp_id", "corp_secret", "admin_userid"]);
    expect(claudePlugin.mcpServers.wecom.env).toEqual({
      WECOM_CORP_ID: "${user_config.corp_id}",
      WECOM_CORP_SECRET: "${user_config.corp_secret}",
      WECOM_ADMIN_USERID: "${user_config.admin_userid}",
    });
    // The secret must never land in settings.json.
    expect(claudePlugin.userConfig.corp_secret.sensitive).toBe(true);
    expect(claudePlugin.userConfig.corp_id.required).toBe(true);
    expect(claudePlugin.userConfig.corp_secret.required).toBe(true);
  });

  test("Codex manifest forwards the same three variables from the host env", () => {
    expect(codexPlugin.mcpServers.wecom.env_vars).toEqual([
      "WECOM_CORP_ID",
      "WECOM_CORP_SECRET",
      "WECOM_ADMIN_USERID",
    ]);
    // `env` and `env_vars` are different Codex fields; carrying Claude Code's
    // `${user_config.*}` env map here would pass literal strings to the server.
    expect(codexPlugin.mcpServers.wecom).not.toHaveProperty("env");
  });
});
