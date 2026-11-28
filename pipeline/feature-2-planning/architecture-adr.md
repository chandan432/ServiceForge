# Feature 2: Parts Reservation — Architecture Decision

**Status:** Proposed for human review; no implementation or approval is claimed.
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
  A reservation records its ID, job, part, quantity, user, request ID, time,
  notes, and status. Seed stock for local use; no real database is added.
- **Protected operation:** Use the same `MockDataStore` lock for every stock
  read or mutation involved in reserve, confirm, or release, and for checking
  job eligibility. Any future job-status mutation that can race with these
  operations must use the same lock. Validate the entire request before
  changing anything; under the lock check the request ID, job, and available
  stock. Prepare the updated stock, reservation, and successful request result
  as one new state, then publish it with a single assignment under the lock.
  If validation or state preparation fails, the previous state remains intact.
  Apply the same prepare-then-publish approach to confirm and release.
- **Retries and release:** Store each successful request ID with its request
  content and original result. A matching retry returns that result; an ID
  reused for different content is rejected. Release changes an active
  reservation to released and restores its stock once; repeated release
  returns success without another stock change.
- **Confirm and critic:** Run an in-process critic in the confirmation action,
  under the same lock as the final status change. It checks reservation,
  job, and stock rules using data only. Rejection or unavailability must not
  finalize the reservation. Human design/test approvals are separate from
  this per-reservation check.

**Proposed assumptions, not yet approved:**

1. One request reserves one part and creates a `HELD` reservation. Confirm
   changes `HELD` to `CONFIRMED`; release changes `HELD` or `CONFIRMED` to
   `RELEASED`. A repeated release is a no-op.
2. Critic rejection or unavailability leaves the reservation `HELD`; it
   continues to reserve stock until released or successfully confirmed.
3. Use a single application instance and one in-process store. Data resets on
   restart. A future multi-instance deployment needs a different concurrency
   and persistence design.

**Open for the learner and mentor:** Confirm critic-failure state and response,
whether requests can contain multiple parts, and who may release a reservation
or whether authentication is required. The A2 specification still needs full
human review.

## Reason

Keeping stock checks and state changes behind one lock is simple for this
in-memory training application and prevents concurrent requests from taking the
same unit. A separate check followed by an unprotected save is simpler to
write but can allow both requests to succeed. The common lock also prevents
release or confirmation from racing with another stock operation.

## Impact

The shared lock serializes reservation work and is not suitable for multiple
application instances. Keep the critical section small and use only a local,
deterministic critic; do not make a network call while holding the lock.
Feature 1's existing booking rules remain in place. If job cancellation or
status updates are introduced later, they must follow the same locking protocol
before the eligibility guarantee can be relied on.
