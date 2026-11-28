# Feature 2 — Parts Reservation

| Field | Value |
|---|---|
| **Status** | Draft requirements — selected policies confirmed by the learner; full review and mentor confirmation remain open |
| **One-line intent** | Let a dispatcher check stock, reserve parts for an already-scheduled job, confirm the reservation after a critic check, and release it. |
| **Depends on** | Feature 1's scheduled job record and its **45-minute travel-buffer decision**. A reservation references an existing scheduled job; it does not book time or change the buffer. |
| **In scope** | Check available quantity; request a positive quantity for a scheduled job; prevent over-reservation; identify retries by request ID; confirm only after a successful reservation critic check; release a reservation; accept job notes as data without allowing them to change rules. |
| **Out of scope** | Backorder creation or fulfillment, partial automatic reservation, purchasing, replenishment, low-stock alerts, editing reservation quantities, changing job schedules, and rebuilding the technician calendar. |

## User stories

- As a dispatcher, I can see a part's available quantity and reserve it for a scheduled job.
- As a dispatcher, I can confirm a reservation after it passes the critic check and release it when no longer needed.
- As a dispatcher, I can retry a request without accidentally creating a duplicate reservation.

## Definition of Done

- A valid request with sufficient stock, including an exact-stock match, reserves the requested quantity and reports success.
- If stock is positive but insufficient, report the available and short quantities; reserve nothing. If stock is zero, report unavailable and create neither a reservation nor a backorder.
- Reject malformed or invalid input as a validation error, report unknown jobs or parts as not found, and reject jobs that are not scheduled.
- The same request ID with the same request content returns the original result without reserving twice; reuse of the ID with different content is rejected. A different request ID is not treated as a retry merely because the content matches.
- Competing requests cannot over-reserve stock or make availability negative; when two eligible requests compete for one remaining unit, exactly one succeeds.
- Confirmation finalizes a reservation only after a successful critic check. If the critic rejects the reservation or is unavailable, the reservation is not finalized.
- Releasing a reservation makes its stock available again; repeating release does not restore stock twice.
- Job notes are treated as data and cannot bypass stock or reservation rules.
- Existing job scheduling and the 45-minute travel-buffer behavior remain unchanged.

**Success metrics:** all sufficient-stock cases reserve the requested quantity; all insufficient-stock cases reserve zero; duplicate retries produce zero additional reservations; repeated release restores stock only once; no scenario produces negative available stock.

## Review annotations

- **[AI REVIEW - dependency]** The prior draft made the scheduled-job prerequisite and the Feature 1 travel-buffer decision explicit without using travel time to calculate inventory.
- **[AI REVIEW - partial and zero stock]** The prior draft proposed rejecting partial requests and creating no backorder. These were labeled assumptions, not approved business rules.
- **[USER POLICY CHOICE]** The learner selected all-or-nothing reservation when stock is insufficient and no backorder when stock is unavailable. The requirements above retain those behaviors.
- **[USER POLICY CHOICE]** The learner selected request-ID-based retries. The requirements now distinguish a retry from a new request with a different ID.
- **[USER POLICY CHOICE]** The learner selected release and critic-checked confirmation for inclusion, aligning the scope with the A3 assignment. The prior draft excluded release.
- **[AI REVIEW - A3 alignment]** The assistant added testable criteria for safe repeat release, critic failure, and job notes that cannot bypass rules. These criteria reflect the A3 assignment; the full spec remains subject to human review.

## Open questions for review

- The learner's proposed A3 answers to the first three questions, plus hold
  expiry and repeated confirmation, are recorded in the
  [architecture decision](../feature-2-planning/architecture-adr.md). They
  still require human and mentor approval and alignment with this spec before
  implementation.
- What is the exact reservation state and response after critic rejection or unavailability?
- Are multiple different parts submitted in one request, and if so is the whole request atomic?
- Who may release a reservation, and are authentication or authorization required?
- How should a retry communicate current status when its original reservation
  has since been released or expired?
- Confirm the course submission path with the mentor: the repository convention uses one numbered spec under `pipeline/features/`.

## Artifacts this feature touches

Pending the A3 design and later developer and tester steps. No Feature 2 application code has been implemented in this task.
