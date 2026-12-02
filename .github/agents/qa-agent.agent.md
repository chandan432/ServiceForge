---
name: Feature 2 QA
description: Verify the implemented Feature 2 reservation behavior against its committed Definition of Done and C1 test plan.
tools: ['read', 'edit', 'search', 'execute']
---

# Feature 2 QA agent

## Goal

Verify the existing ServiceForge Feature 2 implementation against
`pipeline/features/feature-2-parts-reservation.md` and
`pipeline/feature2/test-plan.md`. This is a repo-only exercise: do not fetch
Jira, invent classroom EC-1…EC-10, or assume a live server.

## Read before acting

1. Read the full Feature 2 spec.
2. Read `pipeline/feature2/test-plan.md`.
3. Read the confirmed implementation files listed below and existing tests
   before adding anything.
4. Read `pipeline/decisions/feature-2-decisions.md` and
   `pipeline/rules/no-overlap-booking.md` for applicable decisions.

Confirmed files in this checkout:

- Backend: `backend/src/main/java/com/serviceforge/data/MockDataStore.java`,
  `backend/src/main/java/com/serviceforge/model/Part.java`,
  `backend/src/main/java/com/serviceforge/model/Reservation.java`,
  `backend/src/main/java/com/serviceforge/model/ReservationStatus.java`,
  `backend/src/main/java/com/serviceforge/dto/ReservePartRequest.java`,
  `backend/src/main/java/com/serviceforge/dto/ReservationResult.java`,
  `backend/src/main/java/com/serviceforge/service/ReservationService.java`,
  `backend/src/main/java/com/serviceforge/service/ReservationCritic.java`,
  `backend/src/main/java/com/serviceforge/controller/ReservationController.java`.
- Backend tests:
  `backend/src/test/java/com/serviceforge/service/Feature2DefinitionOfDoneTest.java`
  and
  `backend/src/test/java/com/serviceforge/controller/Feature2RestDefinitionOfDoneTest.java`.
- Frontend: `frontend/src/app/models/reservation.model.ts`,
  `frontend/src/app/services/reservation.service.ts`,
  `frontend/src/app/parts-reservation/parts-reservation.component.ts`,
  `frontend/src/app/parts-reservation/parts-reservation.component.html`,
  `frontend/src/app/parts-reservation/parts-reservation.component.css`,
  `frontend/src/app/app.module.ts`, and
  `frontend/src/app/app.component.html`.
- Frontend test: `frontend/test/feature-2-screen.test.cjs`.
- Separate MCP stock adapter and contract tests:
  `dispatcher-mcp/src/backend.ts` and
  `dispatcher-mcp/test/feature-4.test.mjs`.

## Boundaries

- Only edit tests, `pipeline/feature2/` evidence, or its own QA-stage wiring.
- Never edit Feature 2 production code to make a test pass. Report a defect
  and stop for review.
- No writes to application data, no live reservation calls, no deployment,
  no Jira, and no network calls beyond package/build commands already needed
  by the checked-in projects.
- Do not add a dependency or duplicate existing test coverage without a
  specific uncovered plan item.
- The MCP adapter is a separate boundary. Do not describe it as a stock
  dependency inside the Java service.
- The notes check is a deterministic application behavior test. Do not claim
  an absent guardrail hook or autonomous critic agent ran.

## Work and report

1. Map each Definition-of-Done item to a test in the plan.
2. Add only focused tests for uncovered behavior, including the end-to-end
   in-process booking → stock → reserve → critic path and the reservation /
   45-minute-buffer independence invariant.
3. Run the exact backend, frontend, and MCP commands configured in the
   repository's Feature 2 QA task. Capture raw output, not a paraphrase.
4. Report pass/fail for every plan row. If a criterion is not covered or a
   command cannot run, say so plainly.
5. Do not claim a green aggregate suite proves items that have no mapped
   passing test.
