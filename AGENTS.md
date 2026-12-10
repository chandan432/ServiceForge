# AGENTS.md — ServiceForge

This file is the entry point any coding agent (Claude Code, GitHub Copilot, Codex CLI, or equivalent) should read first when working in this repository. It is intentionally tool-agnostic — every tool-specific file in this repo (`.claude/`, `.github/`) points back to it and to `pipeline/orchestration.md`.

## What this repo is

**ServiceForge** is a Field Service Management platform: work orders, technician scheduling, parts inventory, a customer portal, SLA tracking, mobile dispatch. This boilerplate ships with **Feature 1 — Technician Availability Calendar** already built, as the worked reference for everything built on top of it.

- **Backend:** Java 17, Spring Boot 3, in-memory mock data (no real database — this is a training boilerplate, not a production system).
- **Frontend:** Angular, calling the backend REST API, mock data end to end.

## How to run it

```bash
# Backend (from /backend)
mvn spring-boot:run          # serves http://localhost:8080

# Frontend (from /frontend)
npm install
npm start                    # serves http://localhost:4200
```

## The one rule every agent follows here

**"Develop this feature" is a standing instruction, not a one-off prompt.** Whenever anyone (human or agent) says "develop this feature: <intent>", the work must go through the pipeline defined in **[`pipeline/orchestration.md`](pipeline/orchestration.md)** — memory read → BA → Developer → Tester/QA → independent Review → memory write → PR, in that order, with the relevant skills and rules loaded dynamically. Do not skip straight to writing code, and do not open a PR without the review verdict.

For a guided tour of every stage and its evidence, start at [`docs/README.md`](docs/README.md).

## Where things live

| What | Where |
|---|---|
| The orchestration pipeline (tool-agnostic, read this first) | `pipeline/orchestration.md` |
| Demo hub: stage map, module-to-artifact map, demo runbook | `docs/README.md`, `docs/demo-runbook.md` |
| GitHub Copilot native custom agents | `.github/agents/*.agent.md` |
| GitHub Copilot prompts | `.github/prompts/*.prompt.md` |
| Claude Code native subagents | `.claude/agents/*.md` |
| Reusable Agent Skills | `.claude/skills/*/SKILL.md` |
| Review standard (five-area checklist + feature profiles) | `.github/instructions/review-checklist.instructions.md` |
| Pre-write secrets hook | `.github/hooks/secrets-scan.json` |
| Review reports | `docs/reviews/feature-N-review.md` |
| Project memory (JIT read / approved write) | `memory_pipeline/` — stage CLI `memory_pipeline/pipeline_step.py` |
| Dispatcher MCP server (Feature 4) | `dispatcher-mcp/` |
| One-command pipeline verification | `scripts/verify-pipeline.sh` |
| Automated runner (limits, recovery, hosts, reports) | `pipeline/runner/run.mjs`; curated run evidence in `docs/evidence/` |
| Reverse engineering and target design (Module E): contract, artifacts, gates | `modernization/README.md`; tools `scripts/re/`; pipelines `reverse-engineer` and `target-design` in `pipeline/runner/pipeline.config.json`; frozen subject = git tag `legacy-frozen-v1` |
| Feature specifications (one file per feature — see the [feature-spec convention](pipeline/features/feature-1-technician-availability.md)) | `pipeline/features/feature-N-<slug>.md` |
| Decisions made while building a feature (what later features must remember) | `pipeline/decisions/feature-N-decisions.md` |
| Project-wide rules | `pipeline/rules/*.md` — currently includes `no-overlap-booking.md` |

## Coding conventions

- **Backend (Java/Spring Boot):** package-by-layer (`model`, `data`, `service`, `controller`, `dto`); constructor injection, no field injection; REST endpoints return `ResponseEntity<T>`; validation errors return `400` with an `ApiError` body; not-found returns `404` with an `ApiError` body.
- **Frontend (Angular):** one component per screen area under `src/app/`; HTTP calls isolated in `services/`; no business logic in components — components render and delegate.
- **Both:** no real database, no external services — mock/in-memory data only, seeded at startup. Do not introduce a database dependency without an explicit decision recorded in `pipeline/decisions/`.

## Cross-tool notes

- **Codex / any AGENTS.md-aware CLI agent:** you're already reading the right file. Go to `pipeline/orchestration.md` next.
- **GitHub Copilot:** use `.github/copilot-instructions.md`, `.github/agents/` for native custom agents, and `.github/prompts/` for reusable slash prompts.
- **Claude Code:** see `CLAUDE.md` — it imports this file and adds the subagent/skill wiring specific to Claude Code.

## Native role ownership

The repository has two intentionally separate native agent surfaces:

- `.github/agents/` is the Copilot discovery surface.
- `.claude/agents/` is the Claude Code discovery surface.
- `pipeline/orchestration.md` is the shared source of truth for responsibilities
  and handoff order.

Native wrappers must implement the shared pipeline role; they must not introduce
different scopes or handoff rules. Shared skills remain under
`.claude/skills/` because they are plain Markdown and are reusable by any host
that can read repository files. When a Copilot-only or Claude-only capability
is needed, keep it explicit in the native wrapper instead of changing the
shared pipeline contract.
