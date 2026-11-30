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
