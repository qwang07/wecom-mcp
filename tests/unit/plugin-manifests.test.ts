/**
 * Guards the plugin marketplace manifests against version drift.
 *
 * Publishing a release touches five places that all encode the same version:
 * package.json, src/config.ts (SERVER_VERSION, covered by config.test.ts), the
 * Claude Code and Codex plugin manifests, and the marketplace entry. The
 * manifests additionally pin the npm version inside `args`, so a release that
 * bumps package.json alone would ship plugins that install the OLD server.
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
import marketplace from "../../.claude-plugin/marketplace.json";
import codexMarketplace from "../../.agents/plugins/marketplace.json";
import claudePlugin from "../../plugins/wecom/.claude-plugin/plugin.json";
import codexPlugin from "../../plugins/wecom/.codex-plugin/plugin.json";

const NPM_PACKAGE = "@qwang007/wecom-mcp";

describe("plugin manifests", () => {
  test("marketplace lists exactly one plugin, sourced in-repo", () => {
    // Marketplace and plugin share the name, so users install `wecom@wecom`.
    // Not on Claude Code's reserved-name list (those are all anthropic/claude
    // prefixed plus a few vertical names), so it loads from a third party.
    expect(marketplace.name).toBe("wecom");
    expect(marketplace.plugins).toHaveLength(1);
    expect(marketplace.plugins[0]!.name).toBe("wecom");
    // Both Claude Code and Codex accept a relative-path string source; Codex
    // rejects Claude Code's `{source:"github"}` object form, so keep the string.
    expect(marketplace.plugins[0]!.source).toBe("./plugins/wecom");
  });

  test("Codex catalog is self-contained and agrees with the Claude Code one", () => {
    // Codex has NO .codex-plugin/marketplace.json. Its discovery list is
    // .agents/plugins/marketplace.json, .agents/plugins/api_marketplace.json,
    // .claude-plugin/marketplace.json, .cursor-plugin/marketplace.json — first
    // match wins, all parsed by one schema. Because .agents/ ranks ABOVE
    // .claude-plugin/, Codex reads only this file and never sees the other, so
    // it must carry the full plugin list on its own.
    expect(codexMarketplace.name).toBe(marketplace.name);
    expect(codexMarketplace.plugins).toHaveLength(marketplace.plugins.length);
    expect(codexMarketplace.plugins[0]!.name).toBe(marketplace.plugins[0]!.name);
    expect(codexMarketplace.plugins[0]!.source).toBe(marketplace.plugins[0]!.source);
    expect(codexMarketplace.plugins[0]!.version).toBe(pkg.version);
    // Codex-only: labels the catalog. Kept out of the Claude Code file, which
    // warns "Unknown field 'interface'" under `claude plugin validate`.
    expect(codexMarketplace.interface.displayName).toBe("WeCom Tools");
    expect(marketplace).not.toHaveProperty("interface");
  });

  test("every manifest version matches package.json", () => {
    expect(claudePlugin.version).toBe(pkg.version);
    expect(codexPlugin.version).toBe(pkg.version);
    expect(marketplace.plugins[0]!.version).toBe(pkg.version);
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
