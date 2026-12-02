# Feature 2 — Implementation Record

The learner-approved [Feature 2 spec](../features/feature-2-parts-reservation.md)
and [A3 ADR](../feature-2-planning/architecture-adr.md) govern this work.
Mentor approval is not claimed.

## Local API contract

- `GET /api/parts` returns the catalogue; `GET /api/parts/{sku}` returns one
  part. Each contains `sku`, `name`, and `availableQuantity`.
- `GET /api/jobs/{jobId}/reservations` returns all statuses for an existing job.
- `POST /api/reservations` takes `requestId`, `jobId`, `sku`, `quantity`,
  `user`, and optional `notes`. Creation returns 201; a matching successful
  retry returns 200. Both return `originalResult` (the original HELD
  reservation) and `currentStatus`. Only successful requests are recorded.
  Request content is compared exactly, including notes.
- `POST /api/reservations/{id}/confirm` returns the current reservation.
  `POST /api/reservations/{id}/release` takes `{"user":"..."}` and returns
  the current reservation. An expired reservation remains EXPIRED on release.
- Errors use `{"message":"..."}`. Invalid input is 400, missing resources
  are 404, state/stock/critic conflicts are 409, and unauthorized release is
  403. Insufficient positive stock reports available and short quantities;
  zero stock reports unavailable.

## Local operation

The seeded catalogue is `FILTER-01` (10), `BELT-01` (5), and `VALVE-01` (0).
Any nonblank user can own a hold; the mock identities `dispatcher` and `admin`
may also release another user's hold. These supplied names are impersonable and
provide no real security.

The deterministic local critic checks the held reservation, scheduled job and
nonnegative stock without interpreting notes. Critic rejection or a runtime
failure cannot confirm the reservation. Expiry is lazy, under the store lock,
and is also processed for job-reservation reads. Confirmed stock stays reserved
until released. All state resets on restart; concurrency guarantees cover a
single process only. Future job-status mutations must use the same store lock.

The 45-minute scheduling buffer remains the Feature 1 decision and is not an
inventory calculation. B3 must reconcile its simpler request and no-expiry
assumptions with this contract; no MCP integration is part of Feature 2.

## Learner-approved C1 batch reservation addendum

To cover the C1 handout's partial mid-reservation failure requirement without
changing the existing single-part contract:

- Add `POST /api/reservations/batch`; retain `POST /api/reservations`
  unchanged.
- Accept one scheduled job, a request ID, user, optional notes, and one or more
  `{sku, quantity}` items. Reject empty lists, invalid items, and duplicate
  SKUs.
- A batch is all-or-nothing. Under the existing `MockDataStore` lock, validate
  and prepare every line against local copies, then publish stock, per-item
  reservations, and the batch idempotency result in one state assignment.
  Failure on any line must leave the pre-operation stock, reservations, and
  request records unchanged.
- Success creates one reservation per item. Confirmation and release operate
  on each reservation independently.
- A matching retry returns the original reservation for each line and each
  reservation's current status. Different content, item order, or reuse of
  the request ID across the single and batch endpoints conflicts.
- The batch endpoint is backend-only; the Angular screen and MCP
  `reserve_part_for_job` tool remain single-part.

This behavior was explicitly selected by the learner on 2026-12-02:
additive endpoint, all-or-nothing, independent reservation lifecycle, duplicate
SKUs rejected, backend only. Mentor approval is not claimed.
