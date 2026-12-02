# Feature 2 — Parts Reservation

| Field | Value |
|---|---|
| **Status** | Implementation authorized by the learner using the A3 design; mentor review is separate |
| **One-line intent** | Let a dispatcher check stock, reserve parts for an already-scheduled job, confirm the reservation after a critic check, and release it. |
| **Depends on** | Feature 1's scheduled job record and its **45-minute travel-buffer decision**. A reservation references an existing scheduled job; it does not book time or change the buffer. |
| **In scope** | Check available quantity; reserve one part and positive quantity for a scheduled job or atomically reserve a batch of distinct parts; prevent over-reservation; identify retries by request ID; confirm only after a successful reservation critic check; expire holds after 15 minutes; release a reservation; accept job notes as data without allowing them to change rules. Provide the Angular screen and mock authorization described in the A3 architecture. The batch API is backend-only in this change. |
| **Out of scope** | Partial-success processing of a batch, backorder creation or fulfillment, purchasing, replenishment, low-stock alerts, editing reservation quantities, changing job schedules, multi-part UI changes, and rebuilding the technician calendar. |

## User stories

- As a dispatcher, I can see a part's available quantity and reserve it for a scheduled job.
- As a dispatcher, I can confirm a reservation after it passes the critic check and release it when no longer needed.
- As a dispatcher, I can retry a request without accidentally creating a duplicate reservation.
- As a dispatcher, I can reserve multiple distinct parts for one scheduled job atomically, with each resulting reservation managed independently.

## Definition of Done

- A valid request with sufficient stock, including an exact-stock match, reserves the requested quantity and reports success.
- A read-only parts catalogue exposes each seeded SKU, name and available quantity. A job's reservations can be listed from the same in-memory store for the future B3 dispatch brief.
- If stock is positive but insufficient, report the available and short quantities; reserve nothing. If stock is zero, report unavailable and create neither a reservation nor a backorder.
- Reject malformed or invalid input as a validation error, report unknown jobs or parts as not found, and reject jobs that are not scheduled.
- The REST API returns `400` with `ApiError` for invalid input, `404` with `ApiError` for unknown jobs or parts, and `409` with `ApiError` for insufficient stock.
- The same request ID with the same request content returns the original result without reserving twice; reuse of the ID with different content is rejected. A different request ID is not treated as a retry merely because the content matches.
- A matching retry returns both the original result and the reservation's current status, including after release or expiry.
- Competing requests cannot over-reserve stock or make availability negative; when two eligible requests compete for one remaining unit, exactly one succeeds.
- Confirmation finalizes a reservation only after a successful critic check. If the critic rejects the reservation or is unavailable, the reservation is not finalized.
- An unexpired `HELD` reservation becomes `CONFIRMED` after the critic passes; rejection or unavailability leaves it `HELD`. Repeated confirmation of a `CONFIRMED` reservation returns its current result without another state change or critic check. Confirmation after release or expiry is rejected.
- Releasing a reservation makes its stock available again; repeating release does not restore stock twice.
- The reservation owner or an authorized mock dispatcher/admin may release it; real authentication and authorization are out of scope.
- A hold expires 15 minutes after creation. Before availability, reserve, confirm, or release uses stock, due holds are expired under the shared lock and stock is restored once; confirmation at or after expiry is rejected.
- A screen allows stock availability, reservation, confirmation, and release through Angular services and displays unavailable and critic-failure results.
- Job notes are treated as data and cannot bypass stock or reservation rules.
- Existing job scheduling and the 45-minute travel-buffer behavior remain unchanged.
- **DOD-17 — Atomic batch reservation:** `POST /api/reservations/batch` accepts one job, request ID, user, optional notes, and one or more `{sku, quantity}` items. It validates and prepares every item under the shared store lock, then publishes all stock deductions, reservations, and the idempotency result atomically. If any item is invalid, unknown, or insufficient, no batch reservation or batch request record is published.
- **DOD-18 — Batch identity validation:** Duplicate SKU lines in a batch are rejected. A request ID cannot be reused across single-part and batch endpoints.
- **DOD-19 — Batch retry behavior:** A matching retry returns each original reservation and its current status without reserving stock twice. Reusing the request ID for different content is rejected; item order is part of request content.
- **DOD-20 — Independent item lifecycle:** A successful batch creates one reservation per item, and each reservation can independently be confirmed or released.

**Success metrics:** all sufficient-stock cases reserve the requested quantity; all insufficient-stock cases reserve zero; duplicate retries produce zero additional reservations; repeated release restores stock only once; no scenario produces negative available stock.

## Review annotations

- **[AI REVIEW - dependency]** The prior draft made the scheduled-job prerequisite and the Feature 1 travel-buffer decision explicit without using travel time to calculate inventory.
- **[AI REVIEW - partial and zero stock]** The prior draft proposed rejecting partial requests and creating no backorder. These were labeled assumptions, not approved business rules.
- **[USER POLICY CHOICE]** The learner selected all-or-nothing reservation when stock is insufficient and no backorder when stock is unavailable. The requirements above retain those behaviors.
- **[USER POLICY CHOICE]** The learner selected request-ID-based retries. The requirements now distinguish a retry from a new request with a different ID.
- **[USER POLICY CHOICE]** The learner selected release and critic-checked confirmation for inclusion, aligning the scope with the A3 assignment. The prior draft excluded release.
- **[AI REVIEW - A3 alignment]** The assistant added testable criteria for safe repeat release, critic failure, and job notes that cannot bypass rules. These criteria reflect the A3 assignment.

## Implementation decisions and B3 alignment

The learner authorized the proposed
[A3 architecture](../feature-2-planning/architecture-adr.md), including
single-part requests, mock release permissions, confirmation behavior and
15-minute expiry. A retry returns the original result **and** current status.
Mentor approval is not claimed.

The B3 assignment excludes expiry and describes a simplified reservation
request. This approved Feature 2 design intentionally retains expiry and
request-ID-based retries. The later B3 integration must document and reconcile
those contract differences rather than silently removing either behavior.

## Artifacts this feature touches

- `backend/src/main/java/com/serviceforge/data/MockDataStore.java`
- `backend/src/main/java/com/serviceforge/model/Part.java`
- `backend/src/main/java/com/serviceforge/model/Reservation.java`
- `backend/src/main/java/com/serviceforge/model/ReservationStatus.java`
- `backend/src/main/java/com/serviceforge/dto/ReservePartRequest.java`
- `backend/src/main/java/com/serviceforge/dto/ReservePartItem.java`
- `backend/src/main/java/com/serviceforge/dto/ReservePartsRequest.java`
- `backend/src/main/java/com/serviceforge/dto/BatchReservationResult.java`
- `backend/src/main/java/com/serviceforge/dto/ReservationResult.java`
- `backend/src/main/java/com/serviceforge/service/ReservationService.java`
- `backend/src/main/java/com/serviceforge/service/ReservationCritic.java`
- `backend/src/main/java/com/serviceforge/service/ReservationException.java`
- `backend/src/main/java/com/serviceforge/controller/ReservationController.java`
- `frontend/src/app/models/reservation.model.ts`
- `frontend/src/app/services/reservation.service.ts`
- `frontend/src/app/parts-reservation/parts-reservation.component.ts`
- `frontend/src/app/parts-reservation/parts-reservation.component.html`
- `frontend/src/app/parts-reservation/parts-reservation.component.css`
- `frontend/src/app/app.module.ts`
- `frontend/src/app/app.component.html`
- `backend/src/test/java/com/serviceforge/service/Feature2DefinitionOfDoneTest.java`
- `backend/src/test/java/com/serviceforge/controller/Feature2RestDefinitionOfDoneTest.java`
- `frontend/test/feature-2-screen.test.cjs`
- `pipeline/decisions/feature-2-decisions.md`
- `pipeline/features/feature-2-parts-reservation.md` (this artifact list)
