# LLD: `com.serviceforge.model`

Mode: Rewrite with compliance review (`modernization/target/complexity-routing-table.md`, row `com.serviceforge.model`, total 18; converts first, wave 1). Container: `Backend API`; Java 21, Spring Boot 3.x line, Maven (`modernization/target/target-architecture.md` §4). Tasks: T-03, T-13. Classification: design statements are [Target intention]; legacy facts carry a citation.

## Responsibilities

- Hold the five domain value shapes and two enums the rest of the backend passes around: `Technician`, `Job`, `Part`, `Reservation`, `JobStatus`, `ReservationStatus` (AC-1.1, AC-1.2, AC-4.1, AC-5.3). [Confirmed fact] Legacy fields: `backend/src/main/java/com/serviceforge/model/Technician.java:7-10`, `backend/src/main/java/com/serviceforge/model/Job.java:7-13`, `backend/src/main/java/com/serviceforge/model/Part.java:3`, `backend/src/main/java/com/serviceforge/model/Reservation.java:5-7`, `backend/src/main/java/com/serviceforge/model/ReservationStatus.java:3-5`.
- Not ported (dead-code exclusion list, `modernization/analyse/dead-code-analysis.md`): `Job#setStatus`, `Technician#setName`, `Technician#setRegion`. No code may change a job's status or a technician's name or region, so the types are immutable. [Target intention]
- Compliance review (T-13): `Job.customerName` is PII-01; the type must carry no `toString` that prints it. [Target intention]

## API surface

No HTTP surface. Java types (package `com.serviceforge.model`), all public and immutable:

```java
public record Technician(Long id, String name, String region, List<String> skills) {
    public Technician { skills = skills == null ? List.of() : List.copyOf(skills); } // AC-1.1: never null
}
public enum JobStatus { SCHEDULED, COMPLETED, CANCELLED }   // COMPLETED, CANCELLED are never assigned (business-rules.md:78)
public record Job(Long id, Long technicianId, String customerName, LocalDateTime startTime,
                  LocalDateTime endTime, JobStatus status, String requiredSkill) {} // requiredSkill nullable
public record Part(String sku, String name, int availableQuantity) {}
public enum ReservationStatus { HELD, CONFIRMED, RELEASED, EXPIRED }
public record Reservation(String id, Long jobId, String sku, int quantity, String owner, String requestId,
                          Instant createdAt, Instant expiresAt, String notes, ReservationStatus status) {
    public Reservation withStatus(ReservationStatus s) { return new Reservation(id, jobId, sku, quantity, owner, requestId, createdAt, expiresAt, notes, s); }
}
```

JSON: record component names are the JSON field names, equal to the legacy field names (UP-05, ADR-013); the MCP client re-validates exactly these names (`dispatcher-mcp/src/backend.ts:6-28`). `LocalDateTime` serialises as an ISO local date-time with no zone, `Instant` as an ISO string; the exact legacy rendering is read from the contract replay (T-01), not assumed. [ASSUMPTION] The `Part.availableQuantity` is `int`, so "never null" (AC-4.1) holds by type.

## Data ownership

Owns no state. The types are stored by `MockDataStore` (`com.serviceforge.data`), which is the only owner of instances. `Job.customerName` and `Reservation.owner` are PII-01 and PII-04 values (`modernization/scan/compliance-map.md`); they live in memory only (UP-03, ADR-006).

## Internals

- Records replace the mutable legacy beans; the only mutation in the legacy that is reachable is `Reservation` status change, expressed as `withStatus` (the legacy store replaces whole values, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:38-47`). [Target intention]
- No validation lives here: validation is at the DTO and service (AC-2.3, AC-5.5). The `Technician` compact constructor is the only normalisation.
- Concurrency: all types are immutable, so they are safe to share across the store lock boundary (ADR-003).
- Errors: none thrown.

## Integration

Used by `com.serviceforge.dto`, `com.serviceforge.data`, `com.serviceforge.service` and `com.serviceforge.controller` (fan-in 95, `modernization/target/module-scores-raw.md`). No outside system. Tests: baseline #25, #26, #28 (shapes), written before the dependants (T-03).
