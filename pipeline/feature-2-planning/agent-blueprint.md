# Feature 2: Agent Blueprint

**Status:** Proposed workflow; no separate role agents have been run for this
A3 planning exercise. Existing repository roles are BA, Developer, and Tester; the
classroom's Design role is a proposed additional planning responsibility, not
an existing automated agent.

| Agent | Assigned work | Input needed | Output produced | Handoff to |
|---|---|---|---|---|
| Requirements (BA) | Clarify scope and acceptance criteria | Feature intent, prior decisions, user answers | Reviewed Feature 2 spec and open questions | Design |
| Design | Propose the architecture and identify trade-offs | Reviewed spec, Feature 1 rules and decisions | ADR and design questions | Human design approval, then Build |
| Build (Developer) | Implement only the approved scope | Approved spec, ADR, plan, skills and rules | Code and implementation notes | Test |
| Test (Tester) | Verify the spec's definition of done | Approved spec and completed implementation | Test results and defects | Human test-results approval |

**Order:** Requirements -> Design -> human design approval -> Build -> Test ->
human test-results approval -> delivery. Human approvals are separate from the
reservation critic, which checks every confirmation in the running feature.

If requirements or a business rule are unclear, the responsible agent stops
and asks the human; the human resolves it with the mentor when needed. If
tests fail, the Test agent reports the failing criteria to Build, which fixes
the implementation and returns it for retesting. Missing approval, unresolved
scope, or a failed check stops the handoff rather than silently proceeding.

## Journal — learner review needed

In this workflow the engineer directs small agent tasks and reviews their
outputs rather than relying only on writing code. The learner selected
all-or-nothing reservation and no backorder after reviewing the A2 choices.
The AI assistant proposed the shared-lock design, which still needs human
approval. The learner should add in their own words why they accepted or
rejected an AI suggestion and clarify the open critic and release questions
before submitting this journal.
