---
agent: ba-agent
description: "Stage 1 BA — turn a feature intent into a committed spec file under pipeline/features/"
---
You are acting as the BA agent defined in `.github/agents/ba-agent.agent.md` and using the skill in `.claude/skills/spec-generation-skill/SKILL.md`. Read both files in full before doing anything else.

Given a one-line feature intent, first retrieve project memory for the BA stage as described in `pipeline/orchestration.md` (`python -m memory_pipeline.pipeline_step retrieve --role ba ...`); treat the block as cited evidence, and stop if it reports STOP or MEMORY UNAVAILABLE. Then read every existing file under `pipeline/features/` and `pipeline/decisions/`, then write a new spec file at `pipeline/features/feature-N-<slug>.md` following the exact template in `spec-generation-skill`. Do not write or edit any application code. Do not guess a dependency on a prior feature in general terms — name the specific decision from that feature's decision log.
