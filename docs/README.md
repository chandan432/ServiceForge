# ServiceForge — pipeline demo hub

Start here to explain or demonstrate the AI-native engineering pipeline built in
this repository. Every claim below links to the artifact or evidence behind it.
For the manual walkthrough, see [demo-runbook.md](demo-runbook.md).

## 1. What the pipeline does

One instruction — **"Develop this feature: `<intent>`"** — runs through fixed
stages, each owned by a role with its own instructions, tools and gate. The
single source of truth is [pipeline/orchestration.md](../pipeline/orchestration.md).

```mermaid
flowchart LR
    M0[(Memory read)] --> BA[1 BA<br/>spec] --> H{{Human approves spec}}
    H --> DES[2 Design<br/>ADR + plan] --> H2{{Human approves design}}
    H2 --> M1[(Memory read)] --> DEV[3 Developer<br/>code] --> QA[4 Tester / QA<br/>DoD tests]
    QA -- fail --> DEV
    QA --> REV[5 Review<br/>Ship / No-Ship] -- No-Ship --> DEV
    REV --> MW[(6 Memory write)] --> PR[7 PR + CI<br/>human merge]
    HOOK[[Secrets hook on every write]] -.-> BA & DES & DEV & QA
```

| Stage | Owner (Copilot agent; coordinated by [orchestrator](../.github/agents/orchestrator.agent.md)) | Produces | Gate | Worked example (Feature 2) |
|---|---|---|---|---|
| Memory read | BA / Developer via [pipeline_step.py](../memory_pipeline/pipeline_step.py) | ≤500-token cited memory block | STOP on missing mandatory memory | [memory-audit-report.md](../memory_pipeline/memory-audit-report.md) |
| 1 BA | [ba-agent](../.github/agents/ba-agent.agent.md) | spec under `pipeline/features/` | human approval | [feature-2-parts-reservation.md](../pipeline/features/feature-2-parts-reservation.md) |
| 2 Design | [design-agent](../.github/agents/design-agent.agent.md) | ADR + plan under `pipeline/design/` | human design approval | [feature-2-planning/](../pipeline/feature-2-planning/) (written before this agent existed) |
| 3 Developer | [developer-agent](../.github/agents/developer-agent.agent.md) | code + artifact list | scope/rule conflicts stop | [ReservationService.java](../backend/src/main/java/com/serviceforge/service/ReservationService.java) |
| 4 Tester / QA | [tester-agent](../.github/agents/tester-agent.agent.md), [Feature 2 QA](../.github/agents/qa-agent.agent.md) | per-DoD test results | failure returns to Developer | [validation-report.md](../pipeline/feature2/validation-report.md) |
| 5 Review | [review-agent](../.github/agents/review-agent.agent.md) (read-only) + [checklist](../.github/instructions/review-checklist.instructions.md) | five-area report | any Fail / Needs Human Decision = No-Ship | [feature-2-review.md](reviews/feature-2-review.md), [planted](reviews/feature-2-planted-review.md) |
| 6 Memory write | orchestrator via `pipeline_step remember` | provenance-tagged record | filter discards stdout, secrets, unverified claims | [orchestration.md, stage 5](../pipeline/orchestration.md#5--memory-write-after-an-approved-review) |
| 7 PR | human + GitHub Actions | CI run, merge | human approval | [feature2-validation.yml](../.github/workflows/feature2-validation.yml) |

Cross-cutting controls:

- **Secrets hook** — [secrets-scan.json](../.github/hooks/secrets-scan.json) runs [secrets-scan.mjs](../.github/hooks/secrets-scan.mjs) before every Copilot file write.
- **Rules and skills** — [no-overlap-booking.md](../pipeline/rules/no-overlap-booking.md), [build-code-skill](../.claude/skills/build-code-skill/SKILL.md), [spec-generation-skill](../.claude/skills/spec-generation-skill/SKILL.md), [migration-safety-skill](../.claude/skills/migration-safety-skill/SKILL.md).
- **Decision logs** — [pipeline/decisions/](../pipeline/decisions/) carry named facts from one feature to the next.
- **Wiring proof** — [pipeline-wiring.test.mjs](../scripts/pipeline-wiring.test.mjs) fails if a stage is missing or inconsistent; [verify-pipeline.sh](../scripts/verify-pipeline.sh) runs it with every suite.

### Module E: reverse engineering and target design

The forward pipeline above ends at the frozen checkpoint (git tag `legacy-frozen-v1`). Two further pipelines on the same runner recover the spec from that code and design the target:
`reverse-engineer` (scan, analyse, specify, document; two human gates; locked NFR, compliance and regression baselines) and `target-design` (prerequisite gate, architecture + ADRs, plan, stories).
Each pipeline can also be driven step by step through the `re-orchestrator` and `target-orchestrator` agents; both paths call the same gate code. Deterministic tools (no LLM) are in [scripts/re/](../scripts/re/); the contract and artifact map are in [modernization/README.md](../modernization/README.md).
Every claim carries a `path:line` citation that a tool checks against the frozen tag; the validator's score is recomputed by the runner.

### Automated runner

`node pipeline/runner/run.mjs --pipeline <verify|new-feature|implementer-exercise> [--host copilot|claude]`
runs the stages above end to end with per-stage and per-run limits, retries by failure class,
checkpoints and resume, human spec and design approval gates, and a report per run. Add `--publish` and the
`publish` stage opens a **draft** PR after a Ship (`--publish-no-ship` also allows a labelled `[No-Ship]` draft); it
never merges. Code:
[pipeline/runner/](../pipeline/runner/); config: [pipeline.config.json](../pipeline/runner/pipeline.config.json).
Curated, committed copies of two runs: [evidence/](evidence/README.md). Host switch assessment:
[claude-host-assessment.md](claude-host-assessment.md). Dependency facts for the S-4 decision:
[dependency-triage.md](dependency-triage.md).

## 2. Training module → artifacts

| Module | Topic | Where it lives |
|---|---|---|
| Baseline | Boilerplate, Feature 1, pipeline conventions | [AGENTS.md](../AGENTS.md), [feature-1 spec](../pipeline/features/feature-1-technician-availability.md), [feature-1 decisions](../pipeline/decisions/feature-1-decisions.md) |
| A2 | Overlap-booking bug fix, manual-first | [no-overlap-booking.md](../pipeline/rules/no-overlap-booking.md), [bugfix agent](../.claude/agents/bugfix.md), [AI-use log](../pipeline/session-a2-ai-use-log.md), [reflection](../pipeline/session-a2-reflection.md) |
| A3 | Architecture planning and orchestration | [ADR](../pipeline/feature-2-planning/architecture-adr.md), [implementation plan](../pipeline/feature-2-planning/implementation-plan.md), [design review](../pipeline/feature-2-planning/design-review.md), [agent blueprint](../pipeline/feature-2-planning/agent-blueprint.md), [journal](../pipeline/feature-2-planning/learner-journal.md) |
| B1 | Memory architecture (design first) | [memory-architecture.md](../pipeline/feature-2-memory/memory-architecture.md) |
| B2 | Memory pipeline (design → build) | [memory_pipeline/](../memory_pipeline/), [memory_store.json](../memory_pipeline/memory_store.json), [run-evidence.json](../memory_pipeline/run-evidence.json), [audit](../memory_pipeline/memory-audit-report.md) |
| B3 | MCP server | [feature-3 spec](../pipeline/features/feature-3-dispatch-data-prerequisites.md), [feature-4 spec](../pipeline/features/feature-4-dispatcher-mcp-server.md), [dispatcher-mcp/](../dispatcher-mcp/), [mcp.json](../.vscode/mcp.json) |
| B4 | Guardrails and token economics (design) | [refund-agent-guardrails.md](../pipeline/b4-guardrails/refund-agent-guardrails.md), [refund_cost_estimate.py](../pipeline/b4-guardrails/refund_cost_estimate.py) |
| C1 | Optimize and prove (Feature 2 QA) | [test plan](../pipeline/feature2/test-plan.md), [optimization report](../pipeline/feature2/optimization-report.md), [validation report](../pipeline/feature2/validation-report.md), [AI-use log](../pipeline/feature2/ai-use-log.md), [time log](../pipeline/feature2/time-log.md), [QA agent](../.github/agents/qa-agent.agent.md), [CI](../.github/workflows/feature2-validation.yml) |
| C (implementation agent) | Isolated implementer exercise | [exercise](../pipeline/feature2/implementation-exercise.md), [audit](../pipeline/feature2/implementation-audit.md), [implementer agent](../.github/agents/implementer.agent.md), [code](../pipeline/feature2/exercise/) |
| C2 | Review layer and hooks | [checklist](../.github/instructions/review-checklist.instructions.md), [review agent](../.github/agents/review-agent.agent.md), [hook](../.github/hooks/), [reports](reviews/), [validation runbook](../pipeline/feature2/c2-validation.md), [planted patch](../pipeline/feature2/c2-planted-violation.patch), [AI-use log](../pipeline/feature2/c2-ai-use-log.md) |
| Integration | End-to-end wiring of all stages | [orchestration.md](../pipeline/orchestration.md), [pipeline_step.py](../memory_pipeline/pipeline_step.py), [scripts/](../scripts/), this hub |
| Runner | Automation, limits, recovery, hosts | [pipeline/runner/](../pipeline/runner/), [evidence/](evidence/README.md), [claude-host-assessment.md](claude-host-assessment.md) |

Slides and handouts are kept locally under `training/` (git-ignored).

## 3. Repository layout

Listed in the order you would walk through it in a demo.

```text
1. ENTRY POINTS
AGENTS.md                     start here: tool-agnostic project rules (every AI host reads it)
CLAUDE.md                     Claude Code wiring (imports AGENTS.md; MCP servers, review standard)
.github/copilot-instructions.md   GitHub Copilot wiring

2. THE PIPELINE CONTRACT
pipeline/orchestration.md     stages, handoff files, failure handling, human gates

3. WHO DOES THE WORK (agents, skills, rules)
.github/agents/               Copilot agents: orchestrator, ba, design, developer, tester, qa, review
.claude/agents/               Claude Code agents: the same roles
.claude/skills/               how-to guides (spec, build, migration safety)
.claude/rules/                Claude Code review rule (points at the single checklist)
pipeline/rules/               rules that must always hold (no overlapping bookings, 45-min buffer)
.github/instructions/         the 16-item review checklist (C2)

4. WHAT THE AGENTS PRODUCE
pipeline/features/            specs (one per feature)
pipeline/design/              ADR + plan from the design agent
pipeline/decisions/           decisions later features must remember
pipeline/feature-2-planning/  A3 design for Feature 2 (written before the design agent existed)
docs/reviews/                 review reports (Ship / No-Ship)

5. CONTROLS
memory_pipeline/              memory store + read/write code (B1, B2)
dispatcher-mcp/               MCP server: stock and availability tools (B3)
.mcp.json, .vscode/mcp.json   MCP servers for Claude Code and VS Code
.github/hooks/                pre-write secrets hook + tests (C2)
.claude/settings.json         the same hook registered for Claude Code
pipeline/b4-guardrails/       B4 guardrail and token-cost design (design only)

6. THE APPLICATION
backend/, frontend/           Spring Boot + Angular app (mock data)

7. PROOF (tests and evidence)
pipeline/feature2/            C1 test plan, validation, C2 notes, implementer exercise
.github/workflows/            CI: every suite and the wiring check
scripts/                      verify-pipeline.sh, pipeline-wiring.test.mjs (+ evidence tools)
docs/evidence/                curated, sanitised copies of real pipeline runs

8. AUTOMATION AND SHARING (optional extras)
pipeline/runner/              the pipeline as code: limits, retries, resume, reports
plugins/                      C3: Claude Code and Copilot plugins (PR skills + PR reviewer)
scripts/c3-run.sh             C3: one command for the draft PR and remote review
pipeline/c3/                  C3 runbook and AI-use log
docs/                         this hub, demo scripts, host assessment, dependency triage
```

## 4. Status: done vs still required

| Item | Status | Evidence |
|---|---|---|
| Backend, frontend, MCP, hook, memory, wiring tests | Passing locally and in CI | `scripts/verify-pipeline.sh`, GitHub Actions |
| Memory read/write wired into stages | Done (agents run the stage command; not an automatic IDE hook) | [orchestration.md](../pipeline/orchestration.md), [audit addendum](../memory_pipeline/memory-audit-report.md) |
| Review stage defined and generic | Done; feature profiles in the checklist | [checklist](../.github/instructions/review-checklist.instructions.md) |
| Native hook blocking a write (C2) | **Proven on two hosts:** Copilot CLI denied a fake-token write and allowed a benign one; Claude Code blocked the same fake token (redacted excerpts in [evidence/c2-native-hook](evidence/c2-native-hook/README.md)). Checklist item **S-1 still open for Feature 2**: those writes predate the hook, so no decision covers them. Runner runs (Feature 5) pair each agent write with the hook's decision by argument hash and replay all writes to the final files (6 of 6 exact, [attestation](evidence/20261203T070111-new-feature/review/hook-attestation-posthoc.md)) | [c2-validation.md](../pipeline/feature2/c2-validation.md) |
| Named `review-agent` run (baseline + planted) | **Done.** Baseline: the named Copilot `review-agent` (via Copilot CLI) returned **No-Ship** on S-1 and S-4 ([report](reviews/feature-2-review.md)). Planted violation: the named Claude `review-agent` on a disposable worktree returned **No-Ship** with 10 items not passing, backed by 4 real failing tests ([report](reviews/feature-2-planted-native-review.md)); the earlier static fallback report stays as history | [reviews/](reviews/) |
| Dependency audit findings (S-4) | **Needs human decision** — nobody has signed a risk acceptance; review stays No-Ship. Runtime-only: 8 frontend, 1 MCP finding | [feature-2-review.md](reviews/feature-2-review.md), [dependency-triage.md](dependency-triage.md) |
| MCP host write-approval gate | **Not verified** | [feature-4 decisions](../pipeline/decisions/feature-4-decisions.md) |
| Automated runner on Copilot CLI | Live runs: verify, new-feature (disposable Feature 5), implementer exercise. **Account quota is exhausted**, so no new live Copilot run was possible in this session | [evidence/](evidence/README.md) |
| Automated runner on Claude Code / CodeMie | **One real run:** the `implementer-exercise` pipeline passed on the first attempt with a real Claude agent (31 s, $0.12, hook decisions paired, exercise compiled and tested). The `verify` and `new-feature` pipelines have only been rehearsed with a fake CLI on Claude | [claude-host-assessment.md](claude-host-assessment.md) |
| Spec approval record (who, when, spec hash) | Implemented and unit-tested; no live run has used it yet | [approval.mjs](../pipeline/runner/lib/approval.mjs) |
| Automated draft PR (`publish` stage) | Implemented and tested against a local stand-in for GitHub (bare repo + HTTP stub). **No live run has opened a PR yet**; it needs a real Ship or `--publish-no-ship`, and the Keychain token | [publish.mjs](../pipeline/runner/lib/publish.mjs) |
| Feature 5 (low-stock query) | **Disposable demo, not an approved change; not in the repository.** Review: No-Ship | [evidence/](evidence/README.md) |
| C3 (PR and plugins) | **Built, not yet run.** Plugins, skills, PR-reviewer agent and GitHub MCP config exist and pass validation and wiring tests; the draft PR, remote review and both plugin installs still need the learner's GitHub token and VS Code/Claude sessions | [c3-runbook.md](../pipeline/c3/c3-runbook.md) |
