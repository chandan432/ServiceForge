# Switching the runner from Copilot CLI to Claude Code / CodeMie

**Status: one real Claude run exists (`implementer-exercise`, passed first attempt, $0.12). The `verify` and `new-feature` pipelines have only been rehearsed with a fake CLI on Claude. No Copilot proof is claimed for Claude.**
The runner now has two hosts, `--host copilot` (default) and `--host claude`
(`CLAUDE_BIN=claude` or `CLAUDE_BIN=codemie-claude`). This page lists what changed,
what is verified, and what is still open.

## What was proven where

| Claim | Copilot host | Claude host |
|---|---|---|
| Runner logic (limits, retry, resume, gates, approval, attestation) | 74 offline tests + live runs | same code, same tests |
| Host argv carries every guardrail | unit-tested, used live | unit-tested against `claude --help` v2.1.281 flags |
| A real model call with this runner | yes (`.pipeline-runs/`, curated in [evidence/](evidence/)) | **yes, once**: `implementer-exercise`, 3 model calls, 50,327 tokens, $0.12 (local run folder) |
| Native pre-write hook was invoked on agent writes | yes for the allow path: in the Feature 5 run all 10 agent writes match a hook decision by argument hash. A native *block* of a synthetic token is not demonstrated by anything inspected here (the local hook log also contains test-harness calls, so it cannot prove it) | **no**: the hook is tested by piping Claude-shaped JSON into it, not by Claude Code invoking it |
| Usage and cost reporting | exact tokens + AI credits from `--usage-output-file` | parsed from the `result` event; **unverified against a real run** |
| Live MCP read tools for the reviewer | yes | **no** |

The fake CLI (`pipeline/runner/test/fake-claude.mjs`) emits the event shapes from the
Claude Code documentation. It proves the runner handles those shapes. It cannot prove
that Claude Code emits them.

## Per-concern assessment

### Permissions

| | Copilot | Claude Code (what the runner emits) |
|---|---|---|
| Tool scoping | `--available-tools view grep ...` | `--tools Read,Grep,Glob,Write,Edit` (neutral names mapped) |
| Allow | `--allow-tool write(glob)` | `--allowedTools Edit(./glob) Edit(//<worktree>/glob)` |
| Deny | `--deny-tool shell(git push) write(.github/**) ...` | `--disallowedTools Bash(git push) Bash(git push *) Edit(...)`, plus blanket `Bash`, `WebFetch`, `WebSearch` |
| Unattended prompts | `--no-ask-user` | `--permission-mode dontAsk --permission-prompts none` (anything not pre-approved is denied) |
| Bypass | none used | never `--dangerously-skip-permissions`, never `bypassPermissions` |
| Settings leakage | `--disable-builtin-mcps` | `--setting-sources project`, `--strict-mcp-config` with an always-present (possibly empty) MCP file |

Differences that matter: Claude denies **all** Bash for agent stages (the Copilot stages
have no shell tool either, so this is consistent); the `Edit` rule also covers `Write`
and `MultiEdit`; deny beats allow. Because the exact `Edit(...)` path anchoring is only
documented, not confirmed locally, the runner emits both the relative and the absolute
form so one of them matches. If neither matched, the effect is that writes are
**denied**, not allowed (fail closed), and the stage would fail visibly.

### Hooks

- Claude Code blocks on **exit code 2**; exit 1 is non-blocking and would fail open.
  The repository hook previously exited 1 on inspection errors. It now accepts
  `--host claude`, where every denial and every inspection failure exits 2
  (tested in `.github/hooks/secrets-scan.test.mjs`).
- The hook is registered per run through a generated `--settings` file pointing at the
  stage's worktree copy of `.github/hooks/secrets-scan.mjs`. `--bare` is never used
  because it skips hooks.
- Found while testing: the hook did nothing when launched through a symlinked path
  (macOS `/var` vs `/private/var`), i.e. it would have allowed every write. Fixed and
  regression-tested for both hosts.
- New guardrail on both hosts: before an agent stage may start, the runner pipes a
  synthetic token into the checkout's hook and refuses to run the agent unless it is
  blocked (`hook-canary.json` in each stage folder). This proves the *script* blocks;
  it does not prove the host *invokes* it.
- The Copilot secrets hook (`.github/hooks/secrets-scan.json`) does not run in Claude
  Code. Under Claude the equivalent is the generated settings file above.

### MCP

The runner writes a Copilot-shaped MCP config for the disposable backend. For Claude it
converts it to stdio shape and passes `--mcp-config <file> --strict-mcp-config`, so the
user's global MCP servers never load. Tool names become `mcp__serviceforge__<tool>`;
the reservation write tool is denied for every stage. **Unverified live.**

### Usage reporting and limits

Copilot reports tokens and AI credits; Claude reports tokens and `total_cost_usd`.
The report now shows USD for the Claude host and credits for Copilot, and the engine
enforces `maxCostUsd` at run and stage level plus `--max-budget-usd` inside the host.
The limits in `pipeline.config.json` for Claude (`$25` run, `$2-$6` per stage) are
**conservative first guesses, not measurements**. The first live Claude run should
be read and the numbers tuned. Cache tokens are reported outside `input_tokens` by
Anthropic; the adapter adds them so totals are comparable. A per-step output-token
count is a streaming placeholder, so the early in-flight token kill undercounts
output; the post-stage token check uses the final result.

### Roles

`.claude/agents/ba-agent.md`, `developer-agent.md` and `tester-agent.md` are native
Claude subagents and are used via `--agent`. There is no `.claude` reviewer. The
Claude host therefore feeds `.github/agents/review-agent.agent.md` as plain markdown
via `--append-system-prompt`, marks the run `nonNativeRole`, and the review stage
**rejects** any report that does not state it is not the native Copilot review-agent
run. The Claude subagent definitions list tools such as `Bash` for the developer;
the runner restricts them to the stage's tool list regardless.

### CodeMie specifics

`codemie-claude` is a wrapper that sets `ANTHROPIC_*` environment variables from the
CodeMie profile (SSO provider, base URL, model) and passes the remaining arguments to
`claude`. This session confirmed that `claude` v2.1.281 is installed and that
`claude auth status` reports `loggedIn: true` (a read-only check). Not confirmed:
that `codemie-claude` forwards `-p`, `--settings`, `--mcp-config` and the permission
flags unchanged, and that the CodeMie gateway returns `total_cost_usd`. The wrapper
also writes its own plugin hooks (session tracking) through `--settings`; a second
`--settings` from the runner may conflict. Use `CLAUDE_BIN=claude` first and treat
`codemie-claude` as a separate test.

## Unverified list (single source: `CLAUDE_UNVERIFIED` in `pipeline/runner/lib/hosts/claude.mjs`)

1. `Edit(...)` rule anchoring in `--allowedTools`/`--disallowedTools`.
2. `Write`/`MultiEdit` `tool_input` field names (`file_path`, `content`).
3. That Claude Code actually runs the generated PreToolUse hook in `-p` mode and
   honours exit 2.
4. `tool_result.is_error` and the `permission_denied` event shape.
5. The stop subtype and process exit code when `--max-budget-usd` is hit.
6. `--agent <name>` loading `.claude/agents/<name>.md` in print mode.
7. `codemie-claude` argument forwarding.
8. `--max-turns` is documented but absent from the local `--help`, so it is not used.

## What must happen before Claude is called "proven"

Run these in your own terminal (they use your Claude quota and need you signed in; the runner never logs in).

```bash
export PATH="$HOME/.local/bin:$PATH"
cd /Users/Chandan_Singh/Downloads/ServiceForge
claude auth status                       # must show loggedIn true
CLAUDE_BIN=claude node pipeline/runner/run.mjs --pipeline implementer-exercise --host claude   # step 1: cheapest, no MCP, cap $3
```

Step 1 passes if `.pipeline-runs/latest/report.md` shows `Host: claude`, the `implement-exercise` stage `passed`, a real cost
(not 0), and `implement-exercise/hook-canary.json` shows `"blocked": true`. If the stage fails, send me the report and the
`attempt-1-events.jsonl` tail; the likely causes are the unverified items above (rule anchoring, tool-result field names).

```bash
CLAUDE_BIN=claude node pipeline/runner/run.mjs --pipeline verify --feature feature-2 --host claude   # step 2: full verify, cap $25
```

Step 2 uses the native Claude `review-agent` (now with the two read-only MCP tools); the live-MCP stage starts a disposable backend.
Expected end state: the review stage returns a verdict and the run stops at the ship gate with No-Ship (S-1, S-4). Afterwards update the
table at the top of this page with what actually happened. If `claude` is not what you normally use, repeat with
`CLAUDE_BIN=codemie-claude` as a separate test.

## First live run on Claude (2026-12-07)

`CLAUDE_BIN=claude node pipeline/runner/run.mjs --pipeline implementer-exercise --host claude` completed on the first attempt
(run folder `.pipeline-runs/20261207T064703-implementer-exercise`, local).

| Check | Observed |
|---|---|
| Stages | preflight, worktree, implement-exercise: all passed; 31 s in total |
| Usage and cost | 3 model calls, 50,327 tokens (26,752 from cache), **$0.123 reported by the host**, well under the $3 cap |
| Tools the agent used | Read, Read, Grep, Write, Write (no shell) |
| Path-scoped write rules | both writes succeeded; no permission denials, so the `Edit(...)` allow rules did match |
| Secrets hook | the canary was blocked (exit code 2); both agent writes were scanned with decision `no-objection` and paired to the tool calls by argument hash. The hook fired twice per write because the project settings and the runner's own settings both register it. |
| Output validation | the runner compiled the two files itself and ran the exercise tests: "All tests passed"; the guardrail checks found no violations |
| Role | run as plain markdown from `.github/agents/implementer.agent.md` (no native Claude file), so flagged `nonNativeRole` |
| Repository | untouched (`git status` empty) |

**Still not proven on Claude:** the full `verify` and `new-feature` pipelines, the review stage with real MCP read tools, the denial paths (a blocked write or a refused permission was not triggered, so those event shapes are still unverified), and a budget stop.

