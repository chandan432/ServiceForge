# LLD: `com.serviceforge.dto`

Mode: Rewrite with compliance review (routing table, total 19; wave 1). Container: `Backend API`. Tasks: T-04, T-13. Classification: design statements are [Target intention]; legacy facts carry a citation.

## Responsibilities

- Define the request and response shapes of the 14 endpoints and their validation constraints (AC-2.1, AC-2.3, AC-3.2, AC-5.1 to AC-5.3). [Confirmed fact] Legacy: `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:10-22`, `backend/src/main/java/com/serviceforge/dto/ReservationResult.java:6`, `backend/src/main/java/com/serviceforge/dto/BatchReservationResult.java:5-8`, `backend/src/main/java/com/serviceforge/dto/JobAvailability.java:6-7`, `backend/src/main/java/com/serviceforge/dto/ReservePartRequest.java:3-4`, `backend/src/main/java/com/serviceforge/dto/ReservePartsRequest.java:5-6`, `backend/src/main/java/com/serviceforge/dto/ReservePartItem.java:3`, `backend/src/main/java/com/serviceforge/dto/ApiError.java:3-14`.
- `BookJobRequest` carries `customerName` (PII-01), so the compliance review applies.

## API surface

```java
public record BookJobRequest(@NotNull Long technicianId, @NotBlank String customerName,
                             @NotNull LocalDateTime startTime, @NotNull LocalDateTime endTime,
                             String requiredSkill) {}                                  // AC-2.1, AC-2.3; no length bounds (nfr-baseline.md, Observed)
public record ReservePartRequest(String requestId, Long jobId, String sku, Integer quantity, String user, String notes) {}
public record ReservePartItem(String sku, Integer quantity) {}
public record ReservePartsRequest(String requestId, Long jobId, List<ReservePartItem> items, String user, String notes) {}
public record ReservationResult(Reservation originalResult, ReservationStatus currentStatus) {}
public record BatchReservationResult(List<ReservationResult> reservations) {}          // field name read from the contract replay; legacy at BatchReservationResult.java:5-8
public record JobAvailability(Long jobId, Long technicianId, List<Conflict> conflicts) {
    public record Conflict(Long jobId, LocalDateTime startTime, LocalDateTime endTime) {}   // AC-3.2
}
public record ApiError(String message) {}                                               // body of every failure (UP-05)
```

Record equality is value equality, which the legacy idempotency check relies on (`prior.request().equals(request)`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:89`). The request records must therefore keep `equals` over every field including `notes`. [Confirmed fact for the legacy use; Target intention for the design]

## Data ownership

Owns no state. Request records are retained by `MockDataStore` as part of the idempotency ledgers (`RequestResult`, `BatchRequestResult`); that retention is the only place a request copy persists.

## Internals

- Bean Validation (`jakarta.validation`) applies only to `BookJobRequest` via `@Valid` at `JobController`. The reservation bodies are validated by hand in the controller and service because the legacy accepts a raw JSON tree and refuses anything not matching with `Invalid request` (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:50-54`, `:94-102`); records here are built only after that check. [Confirmed fact]
- `Integer quantity` and `Long jobId` stay boxed so that "missing" is distinguishable from 0 (AC-5.5). [Target intention]
- Failure of the `BookJobRequest` field checks: status and body are NEEDS-EVIDENCE in E1 (AC-2.9). The target copies the value the T-01 harness measures; it must not decide it here (ADR-008).
- No logging of any record (`toString` of `BookJobRequest` and `ReservePartRequest` is overridden to omit `customerName` and `user`). [Target intention]

## Integration

Consumed by `com.serviceforge.controller` (binding) and `com.serviceforge.service` (method arguments), and by `com.serviceforge.data` (ledger values). The JSON field names are the contract that `dispatcher-mcp/src/backend.ts:6-28` and `frontend/src/app/models` mirror; a change needs a superseding ADR (ADR-013). Tests: contract replay (T-01), baseline #21 to #24, #28, #29.
