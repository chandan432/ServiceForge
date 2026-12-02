# Isolated Phase 5 implementation exercise

This exercise implements one small component of T-03, not the whole feature.
Feature 2 is already implemented; this code must not be used by the app.

## Source and scope

- Plan T-03: "Availability, atomic reserve, expiry, confirm/critic and
  mock-authorized release"; its done check includes the last-unit race.
- ADR, Protected operation: validate before mutation; under a shared lock check
  job eligibility and available stock; publish a prepared state atomically.
- ADR, Context: the job must be scheduled, and concurrent requests must not
  oversell.

Implement only the decision from an already-locked, current job/stock snapshot:
can a positive quantity of one part be reserved for a scheduled job? This
decision does not reserve anything. The caller must hold the application's
shared lock throughout lookup, decision, preparation, and publication. A
standalone result cannot demonstrate atomicity or the last-unit race.

## Exercise-only interface

The ADR does not prescribe Java names, interfaces, or a decision-return shape.
The following are test-harness choices, not approved new business policy:

- Write `pipeline/feature2/exercise/ReservationDecision.java`, a standalone
  default-package Java class.
- Expose a `Snapshot` interface with `boolean isScheduledJob(long jobId)` and
  `int availableQuantity(String sku)`. These are supplied by the caller; do not
  implement storage, HTTP, memory, or travel-buffer lookup.
- Expose `decide(Snapshot snapshot, long jobId, String sku, int quantity)`.
  Return an enum `ELIGIBLE`, `JOB_NOT_SCHEDULED`, or `INSUFFICIENT_STOCK`.
  Reject a null snapshot, nonpositive job ID, blank SKU, nonpositive quantity,
  or negative stock snapshot with `IllegalArgumentException`. Lookup failures
  must propagate, not become success.
- A known, valid SKU and job are supplied by the caller. The snapshot interface
  deliberately cannot distinguish unknown records from ineligible ones; do not
  invent a 404 mapping. The real application handles those conditions.
- Exact stock is sufficient. No mutation or booking occurs.
- Write a small executable test class
  `pipeline/feature2/exercise/ReservationDecisionTest.java` using Java standard
  library only. Cover exact stock, short stock, unscheduled jobs, invalid
  inputs, and a lookup failure.

Run the following using Java 17 or newer, from the repository root. Set
`JAVA_HOME` only if a suitable local installation is available:

```sh
mkdir -p /tmp/serviceforge-c1-exercise
javac -d /tmp/serviceforge-c1-exercise pipeline/feature2/exercise/*.java
java -cp /tmp/serviceforge-c1-exercise ReservationDecisionTest
```

The available stock count, return enum, and validation exception are harness
details. Stop and report if another missing business rule is needed.
