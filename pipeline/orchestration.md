# The "develop this feature" pipeline

This is the single, tool-agnostic description of how any feature in this repo gets built. It exists so the same workflow can be followed whether you're driving it from Claude Code, GitHub Copilot, Codex, or reading it yourself. Every tool-specific file in this repo (`CLAUDE.md`, `.github/copilot-instructions.md`, `AGENTS.md`) points here.

## The trigger

Anyone — human or agent — can kick this off with a single instruction:

> **"Develop this feature: `<intent>`"**

That one line is the only input. Everything else below is how it gets turned into a shipped feature.

## Pipeline at a glance

```mermaid
flowchart LR
    M0[(Memory read<br/>JIT, 500 tokens)] --> BA[1 BA<br/>spec]
    BA --> H1{{Human: approve spec<br/>+ review profile}}
    H1 --> M0b[(Memory read<br/>build scope)] --> DEV[2 Developer<br/>code]
    DEV --> QA[3 Tester / QA<br/>DoD tests]
    QA -- fail --> DEV
    QA --> REV[4 Independent review<br/>Ship / No-Ship]
    REV -- No-Ship --> DEV
    REV --> MW[(5 Memory write<br/>approved decisions)]
    MW --> PR[6 PR + CI<br/>human merge]
    HOOK[[Secrets hook: preToolUse<br/>on every file write]] -.-> BA & DEV & QA
```

| Stage | Copilot agent | Claude Code agent | Input | Output / evidence | Gate |
|---|---|---|---|---|---|
| Memory read | run by BA/Developer, or the orchestrator | orchestrator | stage role + query | ≤500-token cited block, or STOP | STOP or unavailable memory halts the stage |
| 1 BA | `ba-agent` | `ba-agent` | intent, specs, decisions, memory | `pipeline/features/feature-N-<slug>.md` | human approves spec |
| 2 Developer | `developer-agent` | `developer-agent` | approved spec, skills, rules, memory | code + spec artifact list | scope/rule conflict halts |
| 3 Tester / QA | `tester-agent` (Feature 2: `Feature 2 QA`) | `tester-agent` | spec DoD, code | tests + per-DoD pass/fail report | failure returns to stage 2 |
| 4 Review | `review-agent` (read-only) | not native — see below | spec, diff, QA + hook evidence | `docs/reviews/feature-N-review.md` | any Fail / Needs Human Decision = No-Ship |
| 5 Memory write | orchestrator | orchestrator | approved decision + its committed source | decision log + memory receipt | discarded/needs_review halts the write |
| 6 PR | human | human | branch | GitHub Actions run, PR | human merge approval |

## Stages

### Memory read (before stages 1 and 2)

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

### 2 — Developer (turns the spec into code)

- **Role definitions:** `.github/agents/developer-agent.agent.md` (Copilot)
  or `.claude/agents/developer-agent.md` (Claude Code)
- **Skills it loads:** `.claude/skills/build-code-skill/SKILL.md` (stack conventions) and, if the change touches the data model, `.claude/skills/migration-safety-skill/SKILL.md`.
- **Rules it must follow:** every rule under `pipeline/rules/*.md` that exists at the time, including the standing technician-booking overlap rule.
- **What it does:** implements the spec from step 1, in the backend and/or frontend as the spec requires, without expanding scope beyond what the spec says. It starts from the build-scope memory block.
- **Output:** working code, committed.

### 3 — Tester / QA (checks the code against the spec)

- **Role definitions:** `.github/agents/tester-agent.agent.md` (Copilot)
  or `.claude/agents/tester-agent.md` (Claude Code). A feature may add a
  dedicated QA agent; Feature 2 uses `.github/agents/qa-agent.agent.md`
  (`Feature 2 QA`) with `pipeline/feature2/test-plan.md`.
- **What it does:** writes and runs tests against the Definition of Done in the spec from step 1 — not against what the code happens to do, but against what it was supposed to do.
- **Output:** test results mapped to each Definition-of-Done item. If they fail, the loop returns to step 2, not step 1 — the spec doesn't change because the code didn't meet it.
- **Live tool check (optional):** the dispatcher MCP server (Feature 4, `dispatcher-mcp/`) has live-backend tests enabled with `B3_LIVE_BACKEND_URL`. It is a product capability exercised by QA, not a pipeline stage.

### 4 — Independent review (after QA, before PR)

After Tester/QA passes, the orchestrator explicitly selects the Copilot
`review-agent` defined in `.github/agents/review-agent.agent.md`. Do not rely
on auto-delegation. Provide the assigned spec path, base/head revisions, diff,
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

### 5 — Memory write (after an approved review)

- **Who:** the orchestrator, only for decisions a human has approved.
- **What:** record the decision in `pipeline/decisions/feature-N-decisions.md`
  first, then store it with provenance:
  `PYTHONPATH=. python -m memory_pipeline.pipeline_step remember --topic <topic> --text "<decision>" --source-path pipeline/decisions/feature-N-decisions.md --source-task feature-N --type-tag decision --memory-type semantic --status active --approval-ref "<who/where approved>"`.
- **Filter:** raw stdout, secrets, live business state and unverified "all tests passed" claims are discarded; a conflicting active record on the same topic returns `needs_review`. Source branch and revision default to the current Git state.
- Commit the updated `memory_pipeline/memory_store.json` with the decision log.

### 6 — PR and merge

Open the PR only after a Ship verdict (or with the No-Ship report attached for
a training demonstration). GitHub Actions (`.github/workflows/feature2-validation.yml`)
reruns the backend, frontend, MCP, hook, memory and pipeline-wiring checks.
A human approves the merge.

## Automated runner

`node pipeline/runner/run.mjs --pipeline <name> [--host copilot|claude]` executes the
stages above (see `pipeline/runner/pipeline.config.json`). It adds, without changing any
stage's responsibility: per-stage and per-run limits (attempts, time, tokens, model calls,
credits or USD), retries by failure class, checkpoints and `--resume`, a human
`--approve spec-approval --approved-by "<name>"` gate recorded with the spec's contract hash,
a pre-write hook canary, an exact-diff hook attestation, and a report per run.
Runner output is git-ignored; use `scripts/curate-evidence.mjs` to commit a sanitized copy.
The runner never signs a risk acceptance, never writes active memory without a recorded
human approval, and never overwrites a tracked review report.

## Guardrails active throughout

- **Secrets hook:** `.github/hooks/secrets-scan.json` runs `.github/hooks/secrets-scan.mjs` before every file-write tool call in a Copilot session and denies writes containing credential patterns.
- **Rules and skills:** `pipeline/rules/*.md` and `.claude/skills/*/SKILL.md`, loaded by the stage that needs them.
- **Hook canary and attestation (runner):** before an agent stage the runner proves the hook blocks a planted synthetic token; afterwards it replays each agent write over the base revision and compares the result with the final files.
- **Wiring check:** `node --test scripts/pipeline-wiring.test.mjs` fails if any stage's agent, prompt, checklist, hook or referenced file is missing or inconsistent. `scripts/verify-pipeline.sh` runs it with every test suite.

## Safe recovery

If any step produces something that doesn't match its input (a spec with no Definition of Done, code that doesn't match the spec, tests that can't run, memory that STOPs), stop and surface that to a human rather than proceeding on a guess. This pipeline has no silent fallback.

## Human checkpoints

A human should look at the output of step 1 (the spec) before step 2 starts — specs are cheap to correct, code is not. Automated work can continue through QA and review unless safe recovery or the review gate stops it. Human risk acceptance, memory writes of approved decisions, and merge/deployment approval are not automated by this pipeline.

## Running this in each tool

- **GitHub Copilot (VS Code):** select **Copilot** as the session target in a trusted workspace (required for repository hooks), then pick each custom agent from the **Agent** dropdown in stage order: `ba-agent` → `developer-agent` → `tester-agent` (or `Feature 2 QA`) → `review-agent`. Custom-agent handoffs and the `.github/prompts/*.prompt.md` slash commands run only in VS Code's Local harness; use them there as conveniences for the same stages.
- **Claude Code:** the three role files under `.claude/agents/` are real Claude Code subagents. Say "develop this feature: `<intent>`" and route through them in order. Claude's BA has no shell tool, so the orchestrator runs the memory read and passes the block. There is no native Claude reviewer; a read-only subagent may follow `.github/agents/review-agent.agent.md` as plain markdown, and its report must say it is not the native Copilot reviewer.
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
| Developer | `.github/agents/developer-agent.agent.md` | `.claude/agents/developer-agent.md` |
| Tester | `.github/agents/tester-agent.agent.md` | `.claude/agents/tester-agent.md` |
| Feature 2 QA | `.github/agents/qa-agent.agent.md` | — |
| Reviewer | `.github/agents/review-agent.agent.md` | — (see above) |
| Bugfix (outside the feature flow) | — | `.claude/agents/bugfix.md` |

GitHub Copilot prompts for the same stages are available under
`.github/prompts/` (Local harness only). These are invocation conveniences, not
separate roles. `.github/agents/implementer.agent.md` is an isolated training
exercise (see `pipeline/feature2/implementation-exercise.md`), not a stage.

A native wrapper must preserve the shared responsibility and handoff contract
above. If host-specific tools or paths differ, keep those differences inside
the wrapper and do not create host-specific versions of the feature pipeline
itself.
