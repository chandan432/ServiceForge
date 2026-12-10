# Capability: one error contract (story S-14)

Proves `ApiErrorAdvice` (ADR-008) reproduces every legacy status and message. Classification: [Target intention].

## Scenarios

| Id | Given / When / Then | ACs covered | Parity anchor (E1 entry and probe ported) |
|---|---|---|---|
| EC-01 | Given the typed exceptions of the target (invalid booking, not found, conflict) with no inheritance between them, when a booking fails for end-not-after-start, unknown technician and conflict, then the answers are 400, 404 and 409 with the legacy messages, and the invalid-booking case is never reported as 404. | AC-2.8 | baseline #31 `JobControllerTest#invalidTimeRangeReturnsBadRequestWithApiError`, #29; this guards the catch-order trap of `backend/src/main/java/com/serviceforge/controller/JobController.java:72-77` |
| EC-02 | Given a failed field check on `POST /api/jobs`, when the legacy tag and the target both receive the same body, then status, body and headers are equal and the harness stores the legacy value. | AC-2.9 | baseline #29 (status 400, empty body); the measurement is the new probe (ADR-008, ADR-009) |
| EC-03 | Given each failure of the reservation endpoints (invalid body, unknown job, unknown part, job not scheduled, 403, 404, 409 variants), when sent, then every answer is `ApiError { message }` with the legacy status and text. | AC-5.13 | baseline #21 `apiErrorsForInvalidUnknownAndInsufficientRequests`, #4 |
