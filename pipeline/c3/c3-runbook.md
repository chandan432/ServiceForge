# C3 runbook: what is built, and the steps only you can run

## Built and verified without logging in

- Plugins `plugins/review-tools-claude/` and `plugins/review-tools-copilot/` (skills `create-pr`, `review-pr`, agent `pr-reviewer`,
  pre-write secrets hook, GitHub MCP config with a token placeholder, README, PLUGIN_INVENTORY).
- Project-level GitHub MCP config: `.mcp.json` (Claude Code) and the `github` server in `.vscode/mcp.json` (prompts for the token).
- `claude plugin validate` passes for the Claude plugin manifest, its skills and its agent.
- Wiring tests check: manifests and versions, inventory completeness, identical skill text, hook patterns identical to the repository hook,
  no application code, no secret-like text, no absolute paths, token placeholders only, and a PR reviewer without write or merge tools.

## Not done yet (needs you)

1. Create a **fine-grained personal access token** (GitHub, Settings, Developer settings): repository `chandan432/ServiceForge` only,
   Pull requests read and write, Contents read, Metadata read. Use the personal account, not the enterprise Copilot login.
   Never paste the token into a file or chat.
2. `export GITHUB_PERSONAL_ACCESS_TOKEN=...` in the terminal that starts Claude Code (and in the environment VS Code starts from).
3. Choose the PR to open. Recommended: head `homework/session-c3`, base `homework/session-c2` (small diff, cheap to review). Push the head
   branch yourself first. Do not raise the same head/base manually; `create-pr` must be the one that creates it.
4. In this repository run `claude --plugin-dir ./plugins/review-tools-claude`, then `/review-tools-claude:create-pr`. Confirm the summary
   when asked. Record the PR URL and number.
5. Run `/review-tools-claude:review-pr <number>`. Refresh **Files changed** and confirm: one submitted review, at least one inline comment
   that names a checklist ID, a No-Ship or Ship verdict in the summary.
6. Plugin evidence, Claude Code: `/plugin` shows it loaded; change `version` to 1.0.1 plus a small safe edit; run `/reload-plugins`;
   confirm the new version. Plugin evidence, VS Code: set `chat.plugins.enabled`, add the plugin path under `chat.pluginLocations`,
   confirm it under **Agent Plugins - Installed**, invoke the skill, bump the version, run **Extensions: Check for Extension Updates**.
   Record the VS Code version.
7. Paste the results into each plugin README ("Test results") and answer the reflection questions in `c3-ai-use-log.md`.

## Known unknowns to check when you run it

- Exact GitHub tool names inside Claude Code for a plugin-provided MCP server. The agent lists both `mcp__plugin_review-tools-claude_github__*`
  and `mcp__github__*`; if the review cannot call a tool, run `/mcp` and correct the names.
- Whether VS Code expands `${CLAUDE_PLUGIN_ROOT}` in a plugin `hooks.json`, and reads `.mcp.json` with `mcpServers` and `${env:...}`.
  VS Code agent plugins are experimental; open the Hooks view and the MCP server list after installing, and fix the files if they show errors.
- Whether the hosted GitHub MCP server accepts your token for write operations on a personal repository.
