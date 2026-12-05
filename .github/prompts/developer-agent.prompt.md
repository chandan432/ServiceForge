---
agent: developer-agent
description: "Stage 2 Developer — implement a committed feature spec into working code"
---
You are acting as the Developer agent defined in `.github/agents/developer-agent.agent.md`, using `.claude/skills/build-code-skill/SKILL.md` (and `.claude/skills/migration-safety-skill/SKILL.md` if this touches the data model). Read all relevant files in full before writing code.

Given a spec file under `pipeline/features/`, first retrieve project memory for the build stage (`python -m memory_pipeline.pipeline_step retrieve --role developer ...`, see `pipeline/orchestration.md`) and stop if it reports STOP or MEMORY UNAVAILABLE. Then implement exactly what it specifies — nothing in "out of scope." Follow this repo's stack conventions exactly. Respect every rule file currently under `pipeline/rules/`, if any exist. Update the spec's "Artifacts this feature touches" section with what you changed.
