# Session A1 - Orientation Journal

Status: AI-assisted draft for learner review. The observations below are based
on the starter repository; personal reflections should be reviewed and
confirmed by the learner before submission.

## Project orientation

ServiceForge is a field-service training application. Feature 1 is the
technician availability calendar; Feature 2, Parts Reservation, is not
implemented in the starter project.

- The backend uses Java 17 and Spring Boot 3.2.5; the frontend uses Angular 17.
  The documented development ports are 8080 and 4200, respectively.
- `MockDataStore` seeds three technicians and three jobs in memory. Changes
  are lost when the application restarts.
- The backend provides `GET /api/technicians`, `GET /api/technicians/{id}`,
  `GET /api/technicians/{id}/jobs`, and `POST /api/jobs`.
- The baseline overlap check compares only identical start times, so jobs with
  different start times can overlap. The decision log also records a
  45-minute travel buffer; the shipped check does not enforce it.

Sources: [README](../README.md), [Feature 1 spec](features/feature-1-technician-availability.md),
[Feature 1 decisions](decisions/feature-1-decisions.md),
[technician controller](../backend/src/main/java/com/serviceforge/controller/TechnicianController.java),
[job controller](../backend/src/main/java/com/serviceforge/controller/JobController.java),
[mock store](../backend/src/main/java/com/serviceforge/data/MockDataStore.java), and
[booking service](../backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java).
These are code and documentation observations, not a claim that the application
was run during this journal review.

## Pipeline and building blocks

[AGENTS.md](../AGENTS.md) is the repository entry point. The starter
[orchestration](orchestration.md) describes BA -> Developer -> Tester, a
human spec checkpoint, and a stop-on-mismatch recovery rule. The
[BA](../.claude/agents/ba-agent.md),
[Developer](../.claude/agents/developer-agent.md), and
[Tester](../.claude/agents/tester-agent.md) definitions describe those roles.
For example, the BA uses the
[spec-generation skill](../.claude/skills/spec-generation-skill/SKILL.md);
the Developer uses the [build-code skill](../.claude/skills/build-code-skill/SKILL.md).
The repository instructions and the 45-minute decision constrain future work.
Maven and the Angular development commands are tools, not agents.

The classroom describes ten governed phases, but the starter's committed
orchestration defines three roles rather than a complete ten-phase system.
The table maps available evidence without assuming that missing artifacts,
gates, or a historical Feature 1 pull request existed.

| # | Classroom phase and role | Expected output | Feature 1 starter evidence |
|---|---|---|---|
| 1 | WHAT - Business Analyst | Requirements/specification | [Feature 1 spec](features/feature-1-technician-availability.md) defines scope and done criteria. |
| 2 | HOW - Design Architect | Design/ADR | The [decision log](decisions/feature-1-decisions.md) records the buffer; no standalone Feature 1 ADR is present. |
| 3 | CHALLENGE - Design Reviewer | Design review | No standalone Feature 1 design-review artifact found. |
| 4 | PLAN - Planner | Implementation plan | No standalone Feature 1 implementation plan found. |
| 5 | MAKE - Implementer | Working code | [Booking service](../backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java) implements booking, with a documented overlap defect. |
| 6 | OPTIMISE - Simplifier | Simplification/reuse review | No separate Feature 1 simplification artifact found. |
| 7 | CHALLENGE - Code Reviewer | Code review | No separate Feature 1 code-review record found. |
| 8 | PROVE - Verifier | Build and verification report | [Service tests](../backend/src/test/java/com/serviceforge/service/TechnicianAvailabilityServiceTest.java) exist, but no Feature 1 test-run report was found in the starter. |
| 9 | ASSESSMENT - Risk Assessor | Risk assessment | The spec documents the overlap defect; no separate risk-assessment report was found. |
| 10 | SHIP - PR Generator | Pull request and delivery record | No historical Feature 1 PR or delivery record is included in the starter repository. |

## Gate and human judgment

- **Gate that should catch the defect:** PROVE. A test that books 09:00-11:00
  and then attempts 10:00-12:00 for the same technician would expose the
  mismatch with the Feature 1 definition of done. The existing test covers an
  identical start time, not this different-start overlap.
- **Gate to strengthen:** Verification should require regression cases for
  interval overlap and the recorded travel buffer, not only a successful build
  or an identical-start test. A passing test suite alone would not demonstrate
  the missing behavior.
- **Human decision:** A person must decide whether to accept the requirements
  and known risk, and whether evidence is sufficient to approve a release.
  An agent can propose the fix and tests, but cannot take ownership of that
  decision.
- **Open question for Q&A:** Where can the class find the original Feature 1
  PR and its ten phase artifacts, or should missing artifacts be recorded as
  gaps in this starter?

## Reflection for learner review

Traditional development emphasizes manually tracing, changing, and testing the
code. AI-native delivery adds explicit direction, artifact review, and
approval gates; engineering judgment and accountability remain human
responsibilities. The distinction between the classroom's ten phases and the
starter's three documented roles is a useful reminder to verify evidence
rather than assume every described gate is already automated.

Before submitting, the learner should confirm or replace this reflection with
their own observations, including which gate they trust least and what they
would check first from ticket to PR.
