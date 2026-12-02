# Feature 2: Parts Reservation — Architecture Decision

**Status:** Approved by the learner for implementation; mentor review is separate. No implementation is claimed.
**Input:** [Feature 2 requirements](../features/feature-2-parts-reservation.md).

## Context

A dispatcher needs to reserve parts for an existing scheduled job without
overselling stock. If two users ask for the last unit at the same time, only
one may succeed. A retry must not create another reservation. Feature 1's
scheduling and 45-minute travel buffer must remain unchanged.

## Decision

- **Angular:** Add a small screen to show availability and let a user reserve,
  confirm, and release a reservation. The component delegates HTTP calls to a
  service and displays unavailable and critic-failure results.
- **Spring Boot:** Add a reservation service and controllers for availability,
  reserve, confirm, and release. A request includes a request ID, job, part,
  quantity, user, and optional job notes. Notes are data, never instructions to
  the reservation rules or the critic.
- **MockDataStore:** Add in-memory parts, reservations, and request-ID results.
  A reservation records its ID, job, part, quantity, owner, request ID,
  creation time, expiry timestamp, notes, and status. Seed stock for local
  use; no real database is added.
- **Protected operation:** Use the same `MockDataStore` lock for every stock
  read or mutation involved in availability, reserve, confirm, release, or
  expiry, and for checking job eligibility. Any future job-status mutation
  that can race with these operations must use the same lock. Validate the
  entire request before changing anything; under the lock check the request
  ID, job, and available stock. Prepare the updated stock, reservation, and
  successful request result as one new state, then publish it with a single
  assignment under the lock.
  If validation or state preparation fails, the previous state remains intact.
  Apply the same prepare-then-publish approach to confirm, release, and expiry.
- **Retries and release:** Store each successful request ID with its request
  content and original result. A matching retry returns that result; an ID
  reused for different content is rejected. Release changes an active
  reservation to released and restores its stock once; repeated release
  returns success without another stock change.
- **Batch reservation addendum (learner-approved):** Preserve the existing
  single-part endpoint and add `POST /api/reservations/batch`. A batch has one
  job, request ID, user, optional notes, and one or more distinct SKU/quantity
  items. Validate all items and prepare updated state under the same store lock;
  publish all deductions, per-item reservations, and the batch request result
  in one inventory-state assignment. Any invalid, unknown, or insufficient
  item rejects the entire batch without publishing partial changes. Duplicate
  SKUs are rejected. A successful batch creates one independent reservation
  per item; each can be confirmed or released independently. A matching retry
  returns every original reservation with its current status. Request content,
  including item order, is compared exactly. Request IDs cannot be reused
  across single and batch endpoints.
- **Confirm and critic:** Run an in-process critic in the confirmation action,
  under the same lock as the final status change. The critic is a runtime
  check, not a human approval gate. It checks reservation, job, and stock
  rules using data only. Human design and test approvals are separate workflow
  gates.

## Resolved Design Questions — Approved by Learner

- **Scope and states:** The existing single-part request reserves one part
  and quantity, creating a `HELD` reservation. The learner-approved batch
  endpoint creates one independent reservation per distinct item. A hold can
  become `CONFIRMED`, `RELEASED`, or `EXPIRED`; a confirmed reservation can be
  released. Repeated release returns success without restoring stock again.
- **Expiry:** A hold expires 15 minutes after creation. Before an availability,
  reserve, confirm, or release operation uses stock, expire due holds under the
  same lock and restore their stock once. At the expiry timestamp a hold is
  no longer confirmable. Expiry is processed on these operations, not by a
  proposed background scheduler.
- **Confirmation:** An unexpired `HELD` reservation is finalized only after
  the critic passes and the hold is still unexpired at finalization.
  Rejection or unavailability leaves it `HELD` until retry, release, or expiry.
  A repeat confirmation of a `CONFIRMED` reservation returns its existing
  result without another state change or critic check. Confirmation after
  release or expiry is rejected.
- **Release permission:** The reservation owner or an authorized
  dispatcher/admin may release it. For training, authorization uses mock
  identity and role data; real authentication and role enforcement are outside
  scope. Mock identities do not provide real security.
- **Deployment:** Use one application instance and in-process store; data
  resets on restart. Multi-instance operation needs a different design.

The learner authorized these decisions for implementation. Mentor approval is
not claimed.

The learner later approved the additive batch-reservation behavior above to
address the C1 handout's partial-failure/rollback case. The handout's
multi-part transaction is now in scope only through this explicit addendum;
partial-success batches remain out of scope. The Angular screen remains
single-part.

**Retry decision:** A matching reservation retry returns the original result
alongside the current reservation status, including after expiry or release.
The original result alone is not proof of a current hold.

**B3 assignment deviation:** This design includes 15-minute expiry, while the
B3 homework assumes expiry is out of scope. The later MCP integration must
document this difference and adapt to the actual Feature 2 request contract.

## Reason

Keeping stock checks and state changes behind one lock is simple for this
in-memory training application and prevents concurrent requests from taking the
same unit. A separate check followed by an unprotected save is simpler to
write but can allow both requests to succeed. The common lock also prevents
release or confirmation from racing with another stock operation.

## Impact

The shared lock serializes reservation work and is not suitable for multiple
application instances. A held reservation blocks stock until release or expiry;
confirmation keeps the stock reserved until release. The proposed 15-minute
limit reduces abandoned holds.
Keep the critical section small and use only a local, deterministic critic; do
not make a network call while holding the lock.
Feature 1's existing booking rules remain in place. If job cancellation or
status updates are introduced later, they must follow the same locking protocol
before the eligibility guarantee can be relied on.
