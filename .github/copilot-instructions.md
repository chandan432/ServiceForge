# Copilot instructions — ServiceForge

Read `AGENTS.md` at the repo root first — it is the tool-agnostic entry point every tool in this repo shares. This file only adds Copilot-specific pointers.

## The pipeline

Any "develop this feature: `<intent>`" request must go through the pipeline in `pipeline/orchestration.md`: memory read → BA → Design → Developer → Tester/QA → independent review → memory write → PR. Do not jump straight to writing code for a new feature or skip review after QA. In VS Code, select the **Copilot** session target (required for the repository secrets hook) and choose each stage's custom agent from the Agent dropdown in order.

## Role definitions

Use the GitHub Copilot native custom agents under `.github/agents/`:

- `orchestrator.agent.md` (coordinates the stages below and stops at human gates)
- `ba-agent.agent.md`
- `design-agent.agent.md` (ADR + plan after spec approval)
- `developer-agent.agent.md`
- `tester-agent.agent.md`
- `review-agent.agent.md` (explicitly invoke after QA)

Feature-specific QA (`qa-agent.agent.md`, shown as "Feature 2 QA") and the
isolated implementation exercise (`implementer.agent.md`) have their own
agents; they do not replace the required build roles or independent review.
Reusable prompts for the four stages are in `.github/prompts/`; they run only
in VS Code's Local harness.
Claude Code native subagents remain under
`.claude/agents/`; `pipeline/orchestration.md` remains the shared role and
handoff contract for both hosts.

## Skills

Load `.claude/skills/build-code-skill/SKILL.md` before writing backend or frontend code — it has the package layout, DI style, REST conventions, and Angular conventions this repo expects. `.claude/skills/spec-generation-skill/SKILL.md` and `.claude/skills/migration-safety-skill/SKILL.md` apply to the BA role and to data-model changes respectively.

## Conventions to always respect

- No real database — mock/in-memory data only (`MockDataStore` on the backend).
- Constructor injection only on the backend; no HTTP calls inside Angular components, always through a service.
- Every feature has exactly one spec file under `pipeline/features/`, never merged with another feature's spec.

## Review standard

The project code-review standard is
`.github/instructions/review-checklist.instructions.md`.
Explicitly invoke `.github/agents/review-agent.agent.md` after QA and before
the PR/ship gate as defined in `pipeline/orchestration.md`. The reviewer must
read the checklist by path, remain read-only, and return a five-area report
with a Ship/No-Ship recommendation. Do not infer hook coverage from tests.
