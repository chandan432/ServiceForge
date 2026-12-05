---
paths:
  - "docs/reviews/**"
  - ".claude/agents/review-agent.md"
---

# Code-review standard (Claude Code)

The project's review standard is the five-area, 16-item checklist in
`.github/instructions/review-checklist.instructions.md`. It is the single source for both hosts; this rule
only makes Claude Code load it and declares how it is used.

- Read that file by path, including the assigned feature's profile, before reviewing any code.
- Every item resolves to Pass, Fail or Needs Human Decision, with file and line evidence. Missing evidence is not Pass.
- Item S-1 verifies that the secrets-scan hook reported clean for this diff; the reviewer checks the recorded
  result and never reruns the scan.
- Any Fail or unresolved Needs Human Decision means No-Ship.
- The review agent is read-only; the orchestrator saves its report to `docs/reviews/feature-N-review.md`.
