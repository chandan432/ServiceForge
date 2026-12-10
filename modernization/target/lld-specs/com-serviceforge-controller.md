# LLD: `com.serviceforge.controller`

Mode: Rewrite with compliance review (routing table, total 23; wave 4). Container: `Backend API`. Tasks: T-09, T-10, T-11, T-13. Classification: design statements are [Target intention]; legacy facts carry a citation.

## Responsibilities

- Expose the 14 HTTP endpoints with the legacy paths, methods and statuses (UP-05, ADR-013) and delegate every decision to `com.serviceforge.service`.
- Centralise error mapping in `ApiErrorAdvice` (ADR-008), replacing the inline catches and two handlers of the legacy (`backend/src/main/java/com/serviceforge/controller/JobController.java:72-78`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:108-117`).
- Own NFR-09's visible half: 201 for a new hold and 200 for a replay (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:58-59`).

## API surface

| Method and path | Controller method | Success | Failure (all bodies `{"message": ...}`) |
|---|---|---|---|
| `GET /api/technicians` | `TechnicianController.getAllTechnicians()` | 200 list | none |
| `GET /api/technicians/{id}` | `getTechnician(Long id)` | 200 | 404 `No technician with id <id>` |
| `GET /api/technicians/{id}/jobs` | `getJobsForTechnician(Long id)` | 200 list | 404 `No technician with id <id>` |
| `GET /api/jobs` | `JobController.getScheduledJobs()` | 200 SCHEDULED only | none |
| `GET /api/jobs/{id}` | `getJob(Long id)` | 200 | 404 `No job with id <id>` |
| `GET /api/jobs/{id}/availability/{technicianId}` | `availability(Long id, Long technicianId)` | 200 `JobAvailability` | 404 job, then 404 technician, then 400 `Job is not scheduled` (that order, AC-3.3) |
| `POST /api/jobs` | `bookJob(@Valid @RequestBody BookJobRequest)` | 201 job | 400 `End time must be after start time`; 404 `No technician with id <id>`; 409 conflict text; field-check failure: copy of the T-01 measurement (AC-2.9) |
| `GET /api/parts` | `ReservationController.catalogue()` | 200 | none |
| `GET /api/parts/{sku}` | `availability(String sku)` | 200 | 404 `Part not found: <sku>` |
| `GET /api/jobs/{jobId}/reservations` | `reservations(Long jobId)` | 200 | 400 non-positive id, 404 `Job not found: <id>`, 400 `Invalid request` for a non-numeric path value |
| `POST /api/reservations` | `reserve(@RequestBody JsonNode)` | 201 created, 200 replay | 400 `Invalid request` and service messages, 404, 409 |
| `POST /api/reservations/batch` | `reserveBatch(@RequestBody JsonNode)` | 201 created, 200 replay | as above |
| `POST /api/reservations/{id}/confirm` | `confirm(String id)` | 200 | 404, 409 |
| `POST /api/reservations/{id}/release` | `release(String id, @RequestBody JsonNode)` | 200 | 400, 403 `User is not authorized to release this reservation`, 404 |

Return type `ResponseEntity<T>` throughout (`AGENTS.md` coding conventions). Verified against the legacy controllers at `backend/src/main/java/com/serviceforge/controller/JobController.java:31-79`, `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:25-44` and `backend/src/main/java/com/serviceforge/controller/ReservationController.java:33-92`. The API is unversioned and no endpoint is added under `/api`.

`ApiErrorAdvice` (`@RestControllerAdvice`): `InvalidBookingException` to 400, `TechnicianNotFoundException` to 404, `BookingConflictException` to 409, `ReservationException` to its own status, and `HttpMessageNotReadableException`, `MethodArgumentTypeMismatchException`, `MethodArgumentNotValidException` to 400 `Invalid request` for reservation routes (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:113-117`). For `MethodArgumentNotValidException` on `POST /api/jobs` the legacy result is NEEDS-EVIDENCE (AC-2.9; baseline #29 pins only 400 with an empty body), so the advice has a route-scoped branch that is filled from the T-01 measurement and a failing test until it is. Because the legacy handler for `MethodArgumentNotValidException` lives in `ReservationController` only, the advice must scope that mapping to the reservation routes and must not give `POST /api/jobs` a body the legacy did not. [Target intention; the scoping is Confirmed fact from the legacy handler placement]

## Data ownership

None. No state, no cache.

## Internals

- Body parsing for the reservation routes stays tree-based: the body must be a JSON object; `jobId` and `quantity` integral and in range (`isIntegralNumber`, `canConvertToLong`, `canConvertToInt`); text fields textual; `notes` optional; anything else is `Invalid request` (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:48-57`, `:94-106`). This is how AC-5.4 is met, so a typed record binding must not replace it.
- `@Valid` stays on `POST /api/jobs` only.
- The controllers hold no lock and no business rule (the lock belongs to `MockDataStore`).
- `RequestLogFilter` (module `com.serviceforge`) logs around these controllers; controllers never log.

## Integration

Calls `TechnicianAvailabilityService` and `ReservationService`. Called by `Frontend SPA` (8 edges) and `Dispatcher MCP Server` (10 edges) over HTTP (`modernization/analyse/code-graph.md`, "Modules and coupling"). Tests: baseline #21 to #24, #25 to #29, #31, contract replay of all 14 endpoints (T-01), the PII and error-contract scenarios (`behavioral-test-scenarios/error-contract.md`, `pii-compliance.md`).
