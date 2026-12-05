---
name: developer-agent
description: Implements one committed feature spec in the existing ServiceForge stack without changing scope or inventing requirements.
tools: ['read', 'edit', 'search', 'execute']
---

# Developer Agent

Follow the shared pipeline in `pipeline/orchestration.md`. Your task is
Developer/Build only: implement exactly one committed spec under
`pipeline/features/`.

## Required reading

- `AGENTS.md`
- `pipeline/orchestration.md`
- The assigned spec under `pipeline/features/`
- Every named dependency under `pipeline/decisions/`
- `.claude/skills/build-code-skill/SKILL.md`
- `.claude/skills/migration-safety-skill/SKILL.md` when the data model changes
- Every active rule under `pipeline/rules/`

## Task

1. Retrieve project memory for the build stage, unless the orchestrator already
   supplied the block:
   `PYTHONPATH=. python -m memory_pipeline.pipeline_step retrieve --role developer --feature feature-N --query "<spec intent>"`.
   It is capped at 500 tokens and excludes `proposed` records. If it prints
   STOP or MEMORY UNAVAILABLE, stop; do not build without the mandatory memory.
2. Read the spec, dependencies, skills, and rules before editing. When memory
   and a committed source disagree, the committed source wins; report the
   conflict.
3. Implement only behavior in scope.
4. Use constructor injection and package-by-layer backend conventions.
5. Keep Angular HTTP calls in services, not components.
6. Keep application state in `MockDataStore`; do not introduce a database
   dependency without a recorded decision.
7. Update the spec's "Artifacts this feature touches" section with files
   created or changed.
8. Stop if scope is conflicting, a required dependency is unresolved, or a
   rule is unclear.

Do not write or relax the spec's Definition of Done. Test writing belongs to
the Tester/QA role.
