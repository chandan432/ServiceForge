# CLAUDE.md — ServiceForge (Claude Code)

@AGENTS.md

The above import brings in the tool-agnostic project rules. Everything below is Claude-Code-specific.

## Subagents

The core stage subagents under `.claude/agents/` match the roles in `pipeline/orchestration.md` (the full list, including the orchestrator, design and review agents, is below):

- `ba-agent` — turns a feature intent into a committed spec under `pipeline/features/`.
- `developer-agent` — implements a committed spec into working code, loading the relevant skills and rules.
- `tester-agent` — writes and runs tests against a spec's Definition of Done.

Invoke them the way you'd invoke any Claude Code subagent, e.g.:

```
"Develop this feature: <intent>" 
→ Claude Code should route this through the orchestrator subagent: ba-agent, then
  design-agent, then developer-agent, then tester-agent, then review-agent, per
  pipeline/orchestration.md — not write code directly.
```

When the same work is invoked from GitHub Copilot, use the native wrappers under
`.github/agents/` and `.github/prompts/`. Do not change the BA, Developer, or
Tester responsibilities based on the host.

Additional Claude subagents: `orchestrator` (coordinates the stages and stops at
human gates), `design-agent` (ADR + plan after spec approval) and `review-agent`
(read-only, checklist-driven Ship/No-Ship). The pipeline also has a memory read
before BA and Developer and an approved-decision memory write before the PR (see
`pipeline/orchestration.md`). Claude's BA has no shell tool, so the orchestrator
runs `python -m memory_pipeline.pipeline_step retrieve ...` and passes the block.
The secrets hook runs in Claude Code through `.claude/settings.json`
(`PreToolUse`, exit code 2 blocks the write).

## Reverse engineering and target design (Module E)

The frozen legacy checkpoint is the git tag `legacy-frozen-v1`; the contract, artifact map and verdict format are in `modernization/README.md`.
E1 agents: `code-inventory-agent`, `code-analysis-agent` + `domain-validator`, `extraction-agent` + `feature-validator`, `synthesis-agent` + `arch-reviewer`, `test-agent`.
E2 agents: `architecture-agent` + `design-validator`, `modernization-planner`, `feature-test-agent`. Validators are read-only and re-open the source; no agent may write APPROVED.
Run them with `node pipeline/runner/run.mjs --pipeline reverse-engineer --host claude` then `--pipeline target-design` (the runner runs the deterministic tools in `scripts/re/` first), or interactively through `re-orchestrator` and `target-orchestrator`, which call the same gate code through `scripts/re/gate.mjs`, `check-artifacts.mjs`, `lock.mjs` and `status.mjs`. Only a person runs `scripts/re/approve.mjs`, in their own terminal; Claude is denied it in `.claude/settings.json`.

## MCP servers

`.mcp.json` registers two servers for Claude Code: `serviceforge` (the dispatcher tools; run
`npm --prefix dispatcher-mcp ci && npm --prefix dispatcher-mcp run build` first and start the backend on port 8080) and
`github` (needs `GITHUB_PERSONAL_ACCESS_TOKEN` in the environment). `.vscode/mcp.json` registers the same servers for VS Code.
The reviewer gets only the two read-only dispatcher tools; the reservation write tool needs explicit human approval.

## Review standard

The code-review standard is the 16-item checklist in
`.github/instructions/review-checklist.instructions.md`, loaded for Claude Code by
`.claude/rules/review-checklist-rule.md` and read by path by `.claude/agents/review-agent.md`.
Any Fail or unresolved Needs Human Decision means No-Ship.

## Skills

Skills live under `.claude/skills/<skill-name>/SKILL.md` (standard Claude Agent Skills format) and are loaded automatically when relevant:

- `build-code-skill` — backend + frontend stack conventions for this repo.
- `spec-generation-skill` — how the BA agent turns intent into a feature spec.
- `migration-safety-skill` — how to evolve the mock data model without breaking existing consumers (there is no real database, but the same discipline applies to the in-memory model).

## Memory note for this repo

Feature-by-feature decisions (the facts a later feature may need to retrieve) are logged under `pipeline/decisions/`, one file per feature — starting with `pipeline/decisions/feature-1-decisions.md`. Do not rely on conversation history alone to carry these facts forward; they are committed here specifically so they can be retrieved on demand instead of kept in context permanently.
