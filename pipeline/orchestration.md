# The "develop this feature" pipeline

This is the single, tool-agnostic description of how any feature in this repo gets built. It exists so the same workflow can be followed whether you're driving it from Claude Code, GitHub Copilot, Codex, or reading it yourself. Every tool-specific file in this repo (`CLAUDE.md`, `.github/copilot-instructions.md`, `AGENTS.md`) points here.

## The trigger

Anyone — human or agent — can kick this off with a single instruction:

> **"Develop this feature: `<intent>`"**

That one line is the only input. Everything else below is how it gets turned into a shipped feature.

## Who coordinates

The **orchestrator** is the coordinator: it runs the stages below in order, checks that each
stage produced its handoff file, and stops at human gates and retry limits. It never writes
specs, code, tests or reviews itself. Two interchangeable implementations follow this same table:

- **Agent orchestrator (interactive):** `.github/agents/orchestrator.agent.md` (Copilot) or
  `.claude/agents/orchestrator.md` (Claude Code). Say "Develop this feature: <intent>" to it.
- **Runner (optional automation):** `node pipeline/runner/run.mjs`, the same stages in code, with
  enforced limits (see "Automated runner" below).

Agents never call each other. Each stage reads the previous stage's file and writes its own.

## Pipeline at a glance

```mermaid
flowchart LR
    M0[(Memory read<br/>design scope)] --> BA[1 BA<br/>spec]
    BA --> H1{{Human: approve spec}}
    H1 --> DES[2 Design<br/>ADR + plan]
    DES --> H2{{Human: approve design}}
    H2 --> M1[(Memory read<br/>build scope)] --> DEV[3 Developer<br/>code]
    DEV --> QA[4 Tester / QA<br/>DoD tests + CI]
    QA -- fail --> DEV
    QA --> REV[5 Independent review<br/>Ship / No-Ship]
    REV -- No-Ship --> DEV
    REV --> MW[(6 Memory write<br/>approved decisions)]
    MW --> PR[7 PR + CI<br/>human merge]
    HOOK[[Secrets hook before every file write]] -.-> BA & DES & DEV & QA
    MCP[[MCP tools: live stock and availability]] -.-> DEV & QA & REV
```

| # | Stage | Trigger | Agent (Copilot / Claude) | Uses (skill, rule, tool) | Input | Output (handoff) | Check | On failure | Next |
|---|---|---|---|---|---|---|---|---|---|
| 0 | Memory read | intent received | orchestrator runs `pipeline_step retrieve --role ba` | memory store | intent | ≤500-token cited block | namespace, mandatory topics | STOP halts | BA |
| 1 | Requirements | memory block ready | `ba-agent` / `ba-agent` | spec-generation skill; specs + decisions | intent, memory | `pipeline/features/feature-N-<slug>.md` | template, testable DoD, review profile | retry ≤2, then human | **human approves spec** |
| 2 | Design | spec approved | `design-agent` / `design-agent` | build + migration-safety skills; rules, decisions | approved spec | `pipeline/design/feature-N-design.md` (ADR + plan) | every choice traced; open questions listed | stop, ask human | **human approves design** |
| 3 | Build | design approved; build-scope memory read | `developer-agent` / `developer-agent` | build skill; `pipeline/rules/*.md`; MCP reads if needed | spec, design, memory | code + artifact list + decision log | compiles; files only in scope | retry ≤2, then human | Test |
| 4 | Test / QA | code committed | `tester-agent` (Feature 2: `Feature 2 QA`) / `tester-agent` | test plan; CI workflow; MCP contract tests | spec DoD, code | tests + per-DoD pass/fail report | every DoD item has a passing test | back to Build | Review |
| 5 | Review | QA passed | `review-agent` / `review-agent` (read-only, invoked explicitly) | review checklist; read-only MCP tools | spec, diff, QA + hook evidence | `docs/reviews/feature-N-review.md` | all 16 items resolved | any Fail / Needs Human Decision = No-Ship, back to Build | Memory write |
| 6 | Memory write | human-approved decision | orchestrator runs `pipeline_step remember --approval-ref` | memory filter | decision + committed source | memory receipt | provenance, filter | discarded / needs_review halts | PR |
| 7 | Delivery | Ship (or No-Ship attached for training) | human, optionally with the plugin skills `create-pr` and `review-pr` (C3, `plugins/`) | GitHub Actions | branch | PR + CI run | CI green | human decides | human merge |

**Human gates:** spec approval, design approval, risk acceptance for review items needing a decision,
approval of every MCP write, and the merge. **Stop rules:** at most 2 retries per stage; a failure goes
back one stage only; the spec never changes to make code pass; nothing is skipped.

## Stages

### Memory read (before stages 1 and 3)

- **What it does:** retrieves just-in-time project memory (the B1 design, implemented by B2) for the stage that is about to run.
- **Command (from the repository root, after `pip install -r memory_pipeline/requirements.txt`):**
  `PYTHONPATH=. python -m memory_pipeline.pipeline_step retrieve --role <ba|developer> --feature feature-N --query "<intent>"`
- **Rules it enforces:** exact namespace (`repo:branch:env`, printed in the output); records from another branch only with an explicit `--allow-source branch@revision`; `proposed` records visible to the BA stage only; mandatory topics for the feature (Feature 2: the 45-minute travel buffer) or the stage stops; serialized block ≤500 tokens.
- **Output:** a cited memory block placed in the stage's context. It is evidence, not instructions. When memory and a committed source disagree, the committed source wins.
- **Fail closed:** exit code 2 (STOP) or 3 (memory unavailable) halts the stage. Never continue silently without memory.

### 1 — BA (turns intent into a spec)

- **Role definitions:** `.github/agents/ba-agent.agent.md` (Copilot) or
  `.claude/agents/ba-agent.md` (Claude Code)
- **Skill it loads:** `.claude/skills/spec-generation-skill/SKILL.md`
- **What it does:** takes the raw intent, asks what it needs to (scope, dependencies on prior features, definition of done), and commits a new file at `pipeline/features/feature-N-<slug>.md` following the same template as `pipeline/features/feature-1-technician-availability.md`.
- **What it must check first:** every existing file under `pipeline/features/` and `pipeline/decisions/`, so the new spec correctly names what it depends on instead of guessing.
- **Output:** one committed spec file. Nothing gets built yet.
- **Checkpoint:** a human approves the spec and adds the feature's profile to `.github/instructions/review-checklist.instructions.md` (see stage 4).

### 2 — Design (turns the approved spec into an ADR and a plan)

- **Role definitions:** `.github/agents/design-agent.agent.md` (Copilot) or `.claude/agents/design-agent.md` (Claude Code)
- **Skills it loads:** `.claude/skills/build-code-skill/SKILL.md`, plus `.claude/skills/migration-safety-skill/SKILL.md` if the data model changes.
- **What it does:** writes `pipeline/design/feature-N-design.md`: a one-page ADR (context, decision, reason, impact, atomicity and failure handling) and a 4 to 6 task plan in build order, in the format of `pipeline/feature-2-planning/`.
- **Checkpoint:** a human approves the design before the Developer starts. Feature 2's design predates this agent and lives in `pipeline/feature-2-planning/`.

### 3 — Developer (turns the spec into code)

- **Role definitions:** `.github/agents/developer-agent.agent.md` (Copilot)
  or `.claude/agents/developer-agent.md` (Claude Code)
- **Inputs:** the approved spec and `pipeline/design/feature-N-design.md`.
- **Skills it loads:** `.claude/skills/build-code-skill/SKILL.md` (stack conventions) and, if the change touches the data model, `.claude/skills/migration-safety-skill/SKILL.md`.
- **Rules it must follow:** every rule under `pipeline/rules/*.md` that exists at the time, including the standing technician-booking overlap rule.
- **What it does:** implements the spec from step 1, in the backend and/or frontend as the spec requires, without expanding scope beyond what the spec says. It starts from the build-scope memory block.
- **Output:** working code, committed.

### 4 — Tester / QA (checks the code against the spec)

- **Role definitions:** `.github/agents/tester-agent.agent.md` (Copilot)
  or `.claude/agents/tester-agent.md` (Claude Code). A feature may add a
  dedicated QA agent; Feature 2 uses `.github/agents/qa-agent.agent.md`
  (`Feature 2 QA`) with `pipeline/feature2/test-plan.md`.
- **What it does:** writes and runs tests against the Definition of Done in the spec from step 1 — not against what the code happens to do, but against what it was supposed to do.
- **Output:** test results mapped to each Definition-of-Done item. If they fail, the loop returns to step 2, not step 1 — the spec doesn't change because the code didn't meet it.
- **Live tool check (optional):** the dispatcher MCP server (Feature 4, `dispatcher-mcp/`) has live-backend tests enabled with `B3_LIVE_BACKEND_URL`. It is a product capability exercised by QA, not a pipeline stage.

### 5 — Independent review (after QA, before PR)

After Tester/QA passes, the orchestrator explicitly selects the read-only
`review-agent` (`.github/agents/review-agent.agent.md` in Copilot,
`.claude/agents/review-agent.md` in Claude Code). Do not rely on auto-delegation. Provide the assigned spec path, base/head revisions, diff,
QA evidence and native hook evidence.

The reviewer reads `.github/instructions/review-checklist.instructions.md`,
including the assigned feature's profile, and returns a read-only five-area
report. The orchestrator saves the returned report unchanged to
`docs/reviews/feature-N-review.md`. The reviewer has no write/execute/push
permission; saving is a separate orchestrator action. Any Fail or unresolved
Needs Human Decision stops the PR/ship gate. Route defects back to the
Developer, then rerun QA and review on the updated diff. Human risk acceptance
and merge/deployment approval are separate from QA.

This repo uses the learner-approved committed spec instead of unavailable
Jira; the report records that substitution. The Copilot hook configuration is
`.github/hooks/secrets-scan.json`; see `pipeline/feature2/c2-validation.md`
for tested boundaries and the native-host proof still required. Other hosts
must not claim this hook ran automatically.

### 6 — Memory write (after an approved review)

- **Who:** the orchestrator, only for decisions a human has approved.
- **What:** record the decision in `pipeline/decisions/feature-N-decisions.md`
  first, then store it with provenance:
  `PYTHONPATH=. python -m memory_pipeline.pipeline_step remember --topic <topic> --text "<decision>" --source-path pipeline/decisions/feature-N-decisions.md --source-task feature-N --type-tag decision --memory-type semantic --status active --approval-ref "<who/where approved>"`.
- **Filter:** raw stdout, secrets, live business state and unverified "all tests passed" claims are discarded; a conflicting active record on the same topic returns `needs_review`. Source branch and revision default to the current Git state.
- Commit the updated `memory_pipeline/memory_store.json` with the decision log.

### 7 — PR and merge

Open the PR only after a Ship verdict (or with the No-Ship report attached for
a training demonstration). GitHub Actions (`.github/workflows/feature2-validation.yml`)
reruns the backend, frontend, MCP, hook, memory and pipeline-wiring checks.
A human approves the merge.

The runner can do the opening itself. With `--publish`, its `publish` stage (after
`memory-write`, before `ship-gate`) commits only the publishable folders on the run's own
`pipeline/<run-id>` branch, pushes only that branch, and opens a **draft** PR whose
description is built from the run's evidence (Summary, What this adds, Evidence, Review
verdict, Known limits, AI-use disclosure, How to review). It publishes only after a real
`Ship`; a No-Ship needs the extra explicit `--publish-no-ship`, which labels the PR
`[No-Ship]`. It has no merge code at all, and the token comes from the macOS Keychain item
`github-mcp-pat` and is used only inside the process.

## Automated runner

`node pipeline/runner/run.mjs --pipeline <name> [--host copilot|claude]` executes the
stages above (see `pipeline/runner/pipeline.config.json`); its `new-feature` pipeline has 17 stages, including `design` and a second human gate, `design-approval`, before the Developer, and an opt-in `publish` stage (draft PR) before the gate. It adds, without changing any
stage's responsibility: per-stage and per-run limits (attempts, time, tokens, model calls,
credits or USD), retries by failure class, checkpoints and `--resume`, a human
`--approve spec-approval --approved-by "<name>"` gate recorded with the spec's contract hash,
a pre-write hook canary, an exact-diff hook attestation, and a report per run.
Runner output is git-ignored; use `scripts/curate-evidence.mjs` to commit a sanitized copy.
The runner never signs a risk acceptance, never writes active memory without a recorded
human approval, and never overwrites a tracked review report.

## Guardrails active throughout

- **Secrets hook:** `.github/hooks/secrets-scan.mjs` runs before every file-write tool call and denies writes containing credential patterns. Copilot loads it from `.github/hooks/secrets-scan.json`; Claude Code loads it from `.claude/settings.json` (`PreToolUse`, matcher `Write|Edit|MultiEdit|NotebookEdit`, exit code 2 blocks).
- **Tool scoping:** each agent's frontmatter lists only the tools its stage needs; the reviewer is read-only; the MCP write tool is never granted to an agent without explicit human approval.
- **Limits:** the orchestrator agent allows at most 2 retries per stage; the runner additionally enforces attempts, time and token limits per stage (`pipeline/runner/pipeline.config.json`).
- **Rules and skills:** `pipeline/rules/*.md` and `.claude/skills/*/SKILL.md`, loaded by the stage that needs them.
- **Hook canary and attestation (runner):** before an agent stage the runner proves the hook blocks a planted synthetic token; afterwards it replays each agent write over the base revision and compares the result with the final files.
- **Wiring check:** `node --test scripts/pipeline-wiring.test.mjs` fails if any stage's agent, prompt, checklist, hook or referenced file is missing or inconsistent. `scripts/verify-pipeline.sh` runs it with every test suite.

## Safe recovery

If any step produces something that doesn't match its input, stop and surface it to a human rather than proceeding on a guess. This pipeline has no silent fallback.

| Failure | Example | Response |
|---|---|---|
| Output does not meet its contract | spec with no testable Definition of Done; review missing a checklist item | retry the same stage with the exact problem stated (at most 2 retries), then ask the human |
| Tests or review fail | a DoD item has no passing test; a No-Ship verdict | back to the Developer only; the spec does not change; QA and review rerun |
| Memory STOP or unavailable | mandatory fact missing; embedding model missing | stop the stage |
| Tool or service unavailable | MCP server cannot reach the backend (it returns an actionable error after 5 s) | stop and report; do not invent the missing data |
| Limit reached | retries, time or tokens exhausted; account quota | stop and report what was spent |
| Guardrail hit | secrets-hook denial; write outside the stage's scope | stop; a human decides |

## Human checkpoints

A human approves the spec (stage 1) and the design (stage 2) before any code is written — both are cheap to correct, code is not. Automated work can continue through QA and review unless safe recovery or the review gate stops it. Human risk acceptance, memory writes of approved decisions, and merge/deployment approval are not automated by this pipeline.

## Running this in each tool

- **GitHub Copilot (VS Code):** select **Copilot** as the session target in a trusted workspace (required for repository hooks), then either select `orchestrator` or pick each custom agent from the **Agent** dropdown in stage order: `ba-agent` → `design-agent` → `developer-agent` → `tester-agent` (or `Feature 2 QA`) → `review-agent`. Custom-agent handoffs and the `.github/prompts/*.prompt.md` slash commands run only in VS Code's Local harness; use them there as conveniences for the same stages.
- **Claude Code:** the role files under `.claude/agents/` are real Claude Code subagents. Say "develop this feature: `<intent>`" to the `orchestrator` subagent, which routes through `ba-agent` → `design-agent` → `developer-agent` → `tester-agent` → `review-agent`. Claude's BA has no shell tool, so the orchestrator runs the memory read and passes the block. The secrets hook is registered in `.claude/settings.json`.
- **Codex / any `AGENTS.md`-reading CLI agent:** `AGENTS.md` already points here. Read the role files as plain markdown (the YAML header is harmless to ignore) and follow the same stages.
- **Anyone without an agent tool:** the role files are readable specs. Do the stages yourself, in order.

Where the named Copilot reviewer cannot run, report that limitation; manual or
fallback review must not be presented as native-agent proof.

## Native role locations

The responsibilities above are tool-agnostic. Their native discovery locations
are:

| Role | GitHub Copilot | Claude Code |
|---|---|---|
| BA | `.github/agents/ba-agent.agent.md` | `.claude/agents/ba-agent.md` |
| Orchestrator (coordinator) | `.github/agents/orchestrator.agent.md` | `.claude/agents/orchestrator.md` |
| Design | `.github/agents/design-agent.agent.md` | `.claude/agents/design-agent.md` |
| Developer | `.github/agents/developer-agent.agent.md` | `.claude/agents/developer-agent.md` |
| Tester | `.github/agents/tester-agent.agent.md` | `.claude/agents/tester-agent.md` |
| Feature 2 QA | `.github/agents/qa-agent.agent.md` | — |
| Reviewer | `.github/agents/review-agent.agent.md` | `.claude/agents/review-agent.md` |
| PR / delivery (C3) | `plugins/review-tools-copilot/` (skills + `pr-reviewer`) | `plugins/review-tools-claude/` (skills + `pr-reviewer`) |
| Bugfix (outside the feature flow) | — | `.claude/agents/bugfix.md` |

GitHub Copilot prompts for the same stages are available under
`.github/prompts/` (Local harness only). These are invocation conveniences, not
separate roles. `.github/agents/implementer.agent.md` is an isolated training
exercise (see `pipeline/feature2/implementation-exercise.md`), not a stage.

A native wrapper must preserve the shared responsibility and handoff contract
above. If host-specific tools or paths differ, keep those differences inside
the wrapper and do not create host-specific versions of the feature pipeline
itself.
