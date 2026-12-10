# LLD: `com.serviceforge.service`

Mode: Rewrite with compliance review (routing table, highest total 24; wave 3). Container: `Backend API`. Tasks: T-06, T-07, T-08, T-13. This module holds the two internal modules of ADR-001: Scheduling (`TechnicianAvailabilityService`) and Parts Reservation (`ReservationService`, `ReservationCritic`). Classification: design statements are [Target intention]; legacy facts carry a citation.

## Responsibilities

- Scheduling: reads, the 45-minute half-open conflict rule and atomic booking (AC-1.9, AC-2.4, AC-2.7, AC-2.8, AC-2.11, AC-2.12, AC-2.13, AC-3.7, AC-3.8). [Confirmed fact] `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:29`, `:75-78`, `:94-109`.
- Parts Reservation: catalogue, lookup, single and batch holds, confirm, release, lazy expiry, idempotency (AC-4.x, AC-5.x, AC-6.x). [Confirmed fact] `backend/src/main/java/com/serviceforge/service/ReservationService.java:32-325`.
- Local confirmation check `ReservationCritic` (AC-6.9): `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:11-20`.
- Owns NFR-01 (15 minutes), NFR-02 (45 minutes), NFR-08 and NFR-09 (`modernization/target/target-architecture.md` §6).

## API surface

```java
@Service public class TechnicianAvailabilityService {
    public static final int TRAVEL_BUFFER_MINUTES = 45;                       // NFR-02
    public TechnicianAvailabilityService(MockDataStore store, Clock clock);
    public List<Technician> getAllTechnicians();
    public Optional<Technician> findTechnician(Long id);
    public List<Job> getJobsForTechnician(Long technicianId);
    public List<Job> getScheduledJobs();                                       // status == SCHEDULED only (AC-3.7)
    public Optional<Job> findJob(Long id);                                     // also the read method ReservationService uses
    public List<Job> conflictsForJob(Job job, Long technicianId);              // excludes job itself (AC-3.8)
    public Job bookJob(Long technicianId, String customerName, LocalDateTime start, LocalDateTime end, String requiredSkill);
        // throws InvalidBookingException (400), TechnicianNotFoundException (404), BookingConflictException (409)
}
@Service public class ReservationService {
    public ReservationService(MockDataStore store, ReservationCritic critic, Clock clock);
    public List<Part> catalogue();                            // sorted by sku
    public Part availability(String sku);                     // 400 "SKU is required", 404 "Part not found: <sku>"
    public List<Reservation> forJob(Long jobId);              // by createdAt ascending
    public ReserveOutcome reserve(ReservePartRequest r);      // record ReserveOutcome(ReservationResult result, boolean created)
    public BatchReserveOutcome reserveBatch(ReservePartsRequest r);
    public Reservation confirm(String id);
    public Reservation release(String id, String user);
}
@Component public class ReservationCritic { public boolean passes(Reservation r, Job job, InventoryState state); }
public class ReservationException extends RuntimeException { HttpStatus status; }   // kept: 400, 403, 404, 409 with the legacy messages
```

Error contract: every message and status is the legacy one, listed in AC-2.8, AC-4.5, AC-5.13 to AC-5.15 and AC-6.6; the `ReservationService` text is at `backend/src/main/java/com/serviceforge/service/ReservationService.java:74-100`, `:125-153`, `:180-222`, `:294-325`. `InvalidBookingException`, `TechnicianNotFoundException` and `BookingConflictException` are three unrelated `RuntimeException` types (the legacy `InvalidBookingException extends IllegalArgumentException`, `backend/src/main/java/com/serviceforge/service/InvalidBookingException.java:3`, is broken on purpose, ADR-008); `ApiErrorAdvice` maps them. [Target intention]

## Data ownership

Stateless; every datum lives in `MockDataStore`. This module may mutate state only through `MockDataStore` while holding its lock.

## Internals

- Booking: validate `end.isAfter(start)` (else `InvalidBookingException("End time must be after start time")`) after the technician lookup, because the legacy order is technician first, then time range (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:87-92`); then `lock.lock()`, compare against `jobsForTechnician` with `start.isBefore(e.end().plusMinutes(45)) && e.start().isBefore(end.plusMinutes(45))`, insert with `store.nextJobId()`, status SCHEDULED, `requiredSkill` stored and never compared with the technician's skills (AC-2.13), unlock in `finally`. Conflict message: `"Technician " + name + " has a conflicting job or travel buffer around " + start`.
- The 4-argument `bookJob` is dead code (exclusion list) and is not ported; baseline #32 to #38, #39 and #40 call it, so the two ported tests are updated to pass `null` as the fifth argument (task T-06 allows either; this design chooses the update). [Target intention]
- Reservation: every public method takes the store lock, calls `expireDue(clock.instant())` first (AC-6.7), then validates in the legacy order: for `reserve`, request fields, batch-id cross-check (409 "used for a batch reservation"), replay check (equal request returns the original with the current status, `created=false`; unequal 409), then job existence, part existence, job SCHEDULED, then stock. Hold: `UUID.randomUUID().toString()` id, `createdAt = now`, `expiresAt = now + Duration.ofMinutes(15)` (NFR-01), new snapshot with reduced stock, record in the ledger, `publishInventory`. Batch: validate (request id, positive job id, user, at least one item, per-item SKU and positive quantity, unique SKUs), then job, then each item in order, building the next snapshot fully before one `publishInventory` (all or nothing, AC-5.11).
- Confirm: expire, load, return as is if CONFIRMED, 409 if not HELD, critic call (exception becomes 409 "Reservation critic unavailable"), expire again, re-load, 409 "Reservation has expired" if no longer HELD, 409 "Reservation critic rejected confirmation" if not passed, final instant check `!finalizedAt.isBefore(expiresAt)` then expire and 409, publish CONFIRMED (`backend/src/main/java/com/serviceforge/service/ReservationService.java:174-211`).
- Release: owner equals `user`, or `user` is `dispatcher` or `admin` (a `Map.of` role set), else 403; RELEASED or EXPIRED returned unchanged; otherwise status RELEASED and stock returned with `Math.addExact` (`:213-230`, `:250-258`). Caller-claimed identity is kept, no authentication (ADR-007).
- Time: `Clock` injected into both services so tests use `Clock.fixed`/an adjustable clock; production uses `Clock.systemDefaultZone()` for booking comparisons of local times and `clock.instant()` for holds. [Target intention]
- Scheduling reads job data through `MockDataStore.findJob`; `ReservationService` reads a job through `TechnicianAvailabilityService.findJob`, not the store directly (G-2 in `modernization/target/guardrails.md`). Baseline #20 (the source text of `ReservationService` mentions neither `TechnicianAvailabilityService` nor `TRAVEL_BUFFER_MINUTES`) conflicts with that read method; the test is ported to assert that `ReservationService` does not use `TRAVEL_BUFFER_MINUTES` and the file reference to the scheduling service is the single `findJob` call. This is a deliberate, flagged deviation from baseline #20 for a person to approve at the gate. [ASSUMPTION]
- Logging: none of `customerName`, `owner`, `user` or `notes` is passed to any logger.

## Integration

Called by `com.serviceforge.controller`; calls `com.serviceforge.data`; uses `com.serviceforge.model` and `com.serviceforge.dto`. No outside system. Tests: baseline #1 to #20, #30 to #40 ported to the target service classes, plus the `Clock`-based expiry tests.
