# LLD: `com.serviceforge.data`

Mode: Rewrite with compliance review (routing table, total 21; wave 2). Container: `Backend API`. Tasks: T-05, T-13. Classification: design statements are [Target intention]; legacy facts carry a citation.

## Responsibilities

- Own all application state in memory: technicians, jobs, the job id counter, the immutable inventory snapshot and the two idempotency ledgers (UP-03, ADR-006). [Confirmed fact] Legacy: `backend/src/main/java/com/serviceforge/data/MockDataStore.java:29-47`.
- Seed the demo data once at startup (AC-4.8, AC-11.1, AC-11.2, AC-11.5): `backend/src/main/java/com/serviceforge/data/MockDataStore.java:60-82`.
- Own the single lock that makes booking and every inventory operation atomic (ADR-003, NFR-08, AC-2.12). [Target intention]

## API surface

```java
@Component
public class MockDataStore {
    public record RequestResult(ReservePartRequest request, Reservation original) {}
    public record BatchRequestResult(ReservePartsRequest request, List<Reservation> original) { /* List.copyOf */ }
    public record InventoryState(Map<String, Part> parts, Map<String, Reservation> reservations,
                                 Map<String, RequestResult> requests, Map<String, BatchRequestResult> batchRequests) { /* Map.copyOf */ }

    public ReentrantLock lock();                       // the one store lock (ADR-003)
    public InventoryState inventory();                 // caller must hold lock()
    public void publishInventory(InventoryState next); // caller must hold lock()
    public List<Technician> technicians();             // unmodifiable
    public Optional<Technician> findTechnician(Long id);
    public List<Job> jobsForTechnician(Long technicianId); // caller holds lock() for check-then-act
    public List<Job> allJobs();                        // copy
    public Job save(Job job);                          // caller holds lock()
    public long nextJobId();                           // AtomicLong from 1
    public Optional<Job> findJob(Long id);             // the one read method Reservation uses (target-architecture §3, G-2)
    @PostConstruct void seed();
}
```

Replaces the legacy `synchronized` members (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:52-58`, `:92-105`). The legacy name `getJobsForTechnician` and the like need not be kept; no external caller uses them. [Target intention]

## Data ownership

This module owns every datum of the system (target-architecture §4, `Backend API` owned data). Nothing is persisted: restart loses state and reseeds (NFR-13, ADR-006). Job ids come from a counter that starts at 1 and the three seed jobs take 1 to 3, so the first booked job is 4 (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:31`, `:107-109`). Seed values, exactly: parts FILTER-01 "Air filter" 10, BELT-01 "Drive belt" 5, VALVE-01 "Valve" 0; technicians 1 "Jordan Reyes" North [HVAC, Electrical], 2 "Priya Nair" South [Plumbing, HVAC], 3 "Sam Okafor" East [Electrical, Appliance]; jobs 1 "Acme Corp" 09:00-11:00 HVAC and 2 "Northwind Traders" 14:00-15:30 Electrical for technician 1, 3 "Globex" 10:00-12:00 Plumbing for technician 2, all today and SCHEDULED (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:62-81`).

## Internals

- Concurrency: one `ReentrantLock` (non-fair default). `lock()` is taken by `TechnicianAvailabilityService.bookJob` around check-and-insert, and by every `ReservationService` public method around read-expire-validate-publish. Lock order has only one lock, so no deadlock between the two services is possible (the reason fine-grained locks were rejected in ADR-003). Callers use `try { lock.lock(); ... } finally { lock.unlock(); }`.
- The inventory snapshot is replaced whole under the lock, never mutated; reads inside the lock see a consistent value (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:49-58`).
- Seed time: "today" is taken from the injected `Clock` at startup (the legacy used `LocalDateTime.now()`, lines 72-80). `seed` runs once from `@PostConstruct`; a second call is not supported. [Target intention]
- Dead code: none ported. `seed` is reachable and kept (`modernization/specify/functional-requirements.md`, "Not catalogued").
- Errors: none thrown; absence is `Optional.empty()`.

## Integration

Used by `com.serviceforge.service` only (fan-in 72 from `service`, `modernization/analyse/code-graph.md`). No network or file access. Tests: baseline #2, #10, #25, #26, #40 and a seed test for AC-11.1, AC-11.2, AC-11.5; a lock test that two threads cannot hold `lock()` at once.
