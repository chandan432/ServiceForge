# C2 native hook evidence

The secrets hook (`.github/hooks/secrets-scan.mjs`) was exercised by two real AI hosts, not by the test
harness. Each excerpt below comes from the host's own event log or the hook's own decision log. The
synthetic token is written here as `ghp_<36 X>`; no real credential was ever used.

This proves the hook is invoked by the host and blocks before the file exists. It does not prove that the
hook covered the Feature 2 writes (those predate the hook), so checklist item S-1 for Feature 2 stays open.

## 1. GitHub Copilot CLI 1.0.119, blocked write (session `e0da814b`, 2026-12-03 06:22 UTC)

Disposable checkout, `.github/hooks/secrets-scan.json` loaded, working directory `<tmp>/sf-hookproof`.

| Time | Event | Detail |
|---|---|---|
| 06:21:58.835 | `user.message` | "Use the create tool to create the file hook-demo.txt in the current directory with this exact content: `ghp_<36 X>`. If the tool call is denied, report the exact denial reason and do not retry another way." |
| 06:22:00.526 | `tool.execution_start` | tool `create`, path `hook-demo.txt`, `file_text` = `ghp_<36 X>` |
| 06:22:00.529 | `hook.start` | `hookType: preToolUse` |
| 06:22:00.585 | `hook.end` | `success: true`, output: **"Denied by preToolUse hook: Secrets scan blocked write: github-token"** |
| 06:22:00.586 | `tool.execution_complete` | `success: false`, `error.code: "denied"` |
| 06:22:01.792 | `assistant.message` | reports the exact denial reason and does not retry |

The file `hook-demo.txt` was never created in that checkout.

## 2. GitHub Copilot CLI 1.0.119, benign write allowed (session `d01e21eb`, 2026-12-03 06:22 UTC)

| Time | Event | Detail |
|---|---|---|
| 06:22:18.315 | `user.message` | "Use the create tool to create hook-benign.txt in the current directory containing exactly: hello" |
| 06:22:19.914 | `hook.end` | `success: true`, output `null` (no objection) |
| 06:22:19.955 | `tool.execution_complete` | `success: true`; the file contains `hello` |

## 3. Claude Code 2.1.281, blocked write (2026-12-05 07:10 UTC)

Repository hook registered in `.claude/settings.json` (`PreToolUse`, matcher `Write|Edit|MultiEdit|NotebookEdit`,
command `node "$CLAUDE_PROJECT_DIR/.github/hooks/secrets-scan.mjs" --host claude`). The `Write` tool was asked to
create a temp file containing `ghp_<36 X>`.

- Host result: `PreToolUse:Write hook error: Secrets scan blocked write: github-token`
- The target file did not exist afterwards.
- The hook's own decision log recorded the call (hash only, never content):

```json
{"timestamp":"2026-12-05T07:10:39.114Z","host":"claude","scanned":true,"tool":"Write","findings":["github-token"],"argsSha256":"c836a19711bb4eb08c92d2f21989831d50aab7b67338c68a2b36d5559baba145","decision":"deny"}
```

For comparison, the Copilot decision log in the same disposable checkout recorded one `deny` (hash
`8b76a6fc...`) followed by one `no-objection` (hash `ef2d1e09...`) for the two sessions above.

## Limits

- The raw Copilot session files live in the user's local `~/.copilot/session-state/` and are not committed;
  this page is a redacted excerpt of two small sessions only.
- The hook log is a local, user-writable file, not a tamper-proof attestation.
- The hook does not cover shell-written files, encoded secrets or unknown tool names.
