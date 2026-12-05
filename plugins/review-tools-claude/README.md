# review-tools-claude v1.0.0

Reusable pull-request workflow: open a draft PR deliberately and review it remotely against the repository checklist, with a pre-write secrets hook.

## What it contains

- Skill `create-pr`: opens a **draft** PR through GitHub MCP, only on explicit request, after showing repository, head, base and draft status for confirmation.
- Skill `review-pr`: reads the repository's committed review checklist by path, fetches the remote PR diff, and submits one batched review (pending review, anchored comments, `submit_pending` with `COMMENT`).
- Agent `pr-reviewer`: read and search plus only the three GitHub tools needed for the review transaction.
- Hook: a pre-write secrets scan (same patterns as the repository's `.github/hooks/secrets-scan.mjs`).
- `.mcp.json`: the hosted GitHub MCP server; the token is a placeholder read from `GITHUB_PERSONAL_ACCESS_TOKEN`.

## What stays in the consuming repository

The review checklist (`.github/instructions/review-checklist.instructions.md`), specs, rules and review reports. The plugin
does not ship them, so each project keeps its own standard.

## Install and test

1. `claude plugin validate ./plugins/review-tools-claude` (expect no errors).
2. `export GITHUB_PERSONAL_ACCESS_TOKEN=<your fine-grained token>` in the shell that starts Claude (never in a file).
3. `claude --plugin-dir ./plugins/review-tools-claude` and run `/plugin` to confirm it is loaded.
4. Invoke `/review-tools-claude:create-pr` or `/review-tools-claude:review-pr <PR number>`; the agent is `pr-reviewer`.
5. Update: bump `version` in `.claude-plugin/plugin.json`, make a small change, run `/reload-plugins`, confirm the new version.

Token: a **fine-grained personal access token** limited to the one repository with Pull requests read/write, Contents read and
Metadata read. Use a personal token, not an enterprise Copilot login (an enterprise account can refuse writes to a personal repository).

## Portability

Skills are identical text in both plugins. The agent, hook and `.mcp.json` registration are client-specific
(Claude Code uses `.claude-plugin/plugin.json`, `hooks/hooks.json`, `agents/pr-reviewer.md`); identical files are not assumed to behave identically across clients.

## Inspected before installing

- `hooks`: runs `scripts/secrets-scan.mjs` before file writes. It reads the write payload, matches four credential patterns, appends a hash-only
  decision line under the project's `.c2-hook-evidence/`, and exits 2 / denies on a match. It makes no network calls.
- `.mcp.json`: connects to `https://api.githubcopilot.com/mcp/` with your token. Risk if not inspected: a malicious plugin could point this
  at another server and send your token there, or its hook could run arbitrary commands on every write.

## Test results

Not yet recorded. Add them here after running the steps above: validation output, the PR URL and number, the loaded-plugin check,
and the version-bump reload result.

## Version log

- 1.0.0: initial release.
