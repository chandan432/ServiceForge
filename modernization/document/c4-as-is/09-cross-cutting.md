# 09 Cross-cutting

Status: draft

## Summary

Error handling is a hand-built mapping to `ApiError { message }` bodies with 400/403/404/409; there is no global advice class. Logging and metrics do not exist in the backend. Validation is split across Bean Validation (bookings), hand-written JSON checks (reservations), client-side checks (UI) and zod (MCP). Concurrency control is in-process locking on the store, valid for a single JVM only. Configuration is two properties plus one environment variable and two hard-coded URLs.

## Error handling

| Where | Behaviour | Source |
|---|---|---|
| `ApiError` | body `{ "message": ... }` | `backend/src/main/java/com/serviceforge/dto/ApiError.java:3-14` |
| `JobController` | `POST /api/jobs` catches `InvalidBookingException` (400), `IllegalArgumentException` (404 for unknown technician), `IllegalStateException` (409 for conflict); the three read endpoints answer 404 or 400 with `ApiError` | `backend/src/main/java/com/serviceforge/controller/JobController.java:36-60`, `backend/src/main/java/com/serviceforge/controller/JobController.java:62-79` |
| `TechnicianController` | 404 `ApiError` for an unknown technician | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:30-42` |
| `ReservationController` | `@ExceptionHandler(ReservationException)` returns its status with `ApiError`; a second handler returns 400 "Invalid request" for unreadable JSON and bad path types | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:108-117` |
| `ReservationException` | carries an `HttpStatus` | `backend/src/main/java/com/serviceforge/service/ReservationException.java:5-16` |
| Global advice | Not found in source code (searched: `@ControllerAdvice`, `@RestControllerAdvice` in `backend/src`; no match) | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:9-27` |
| Bean Validation failure on bookings | status and body: NEEDS-EVIDENCE; `JobController` declares no handler | `backend/src/main/java/com/serviceforge/controller/JobController.java:63` |
| `Frontend SPA` | components show the server `message` when present, else a generic text | `frontend/src/app/parts-reservation/parts-reservation.component.ts:89-92`, `frontend/src/app/technician-calendar/technician-calendar.component.ts:70-72` |
| `Dispatcher MCP Server` | `BackendError` codes `TIMEOUT`, `INVALID_RESPONSE`, `CONNECTION_ERROR`, `BACKEND_ERROR`; 400/403/404/409 messages passed on, other failures generic | `dispatcher-mcp/src/backend.ts:65-97` |

## Logging and observability

Backend: Not found in source code (searched: `Logger`, `slf4j`, `log.` in `backend/src`; no match; `modernization/scan/nfr-baseline.md:32`). Frontend: only `console.error` at bootstrap (`frontend/src/main.ts:5`). MCP: no logging call found (searched: `console.log` in `dispatcher-mcp/src`, see `modernization/specify/functional-requirements.md:359`). Metrics, tracing, health endpoint or audit trail: Not found in source code (searched: `actuator` in `backend/pom.xml:24-38`; no actuator dependency). Any logging, metric or audit target: NEEDS-EVIDENCE (`modernization/scan/nfr-baseline.md:32`).

## Validation

| Layer | Rule | Source |
|---|---|---|
| Backend, bookings | `@NotNull` technician and times, `@NotBlank` customer name, `@Valid` on the body; end after start checked in the service | `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:10-22`, `backend/src/main/java/com/serviceforge/controller/JobController.java:63`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:90-92` |
| Backend, reservations | body must be a JSON object with integral `jobId` and `quantity` and string text fields; then request, id, SKU, user and quantity checks | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:50-54`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:74-79`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:311-317` |
| Backend, batches | request id, job, user, at least one item, positive quantities, no duplicate SKU | `backend/src/main/java/com/serviceforge/service/ReservationService.java:260-281` |
| Frontend | pre-send checks with fixed messages; not authoritative | `frontend/src/app/technician-calendar/technician-calendar.component.ts:49-53`, `frontend/src/app/parts-reservation/parts-reservation.component.ts:36-40`, `frontend/src/app/parts-reservation/parts-reservation.component.ts:47-51` |
| MCP | strict zod input; positive ids; quantity up to 2147483647; response shapes parsed with `safeParse` | `dispatcher-mcp/src/index.ts:20-23`, `dispatcher-mcp/src/backend.ts:3-4`, `dispatcher-mcp/src/backend.ts:92-97` |
| Length bounds on any text field | Not found in source code (`modernization/scan/nfr-baseline.md:41`) | `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:10-20` |

## Concurrency

| Mechanism | Scope | Source |
|---|---|---|
| `synchronized (dataStore)` around conflict check and insert | one booking at a time | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:94-109` |
| `synchronized (store)` in every inventory operation | one inventory operation at a time | `backend/src/main/java/com/serviceforge/service/ReservationService.java:45`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:54`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:62`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:80`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:121`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:176`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:216` |
| Immutable `InventoryState` snapshot, replaced whole | readers never see partial updates | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:38-47`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:56-58` |
| `AtomicLong` job id counter | sequential job ids | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:31` |
| Idempotent request ids | safe retry for holds | `backend/src/main/java/com/serviceforge/service/ReservationService.java:84-92` |
| Lazy expiry, no scheduler | holds expire only when an operation runs; Not found in source code (searched: `@Scheduled`, `@EnableAsync` in `backend/src`; no match) | `backend/src/main/java/com/serviceforge/service/ReservationService.java:232-248` |
| Confirm with a critic | expiry re-checked around the critic call | `backend/src/main/java/com/serviceforge/service/ReservationService.java:185-207` |

All locks are in-process: single JVM only (`modernization/scan/nfr-baseline.md:20`). Throughput and thread configuration: NEEDS-EVIDENCE (`modernization/scan/nfr-baseline.md:29`).

## Configuration

| Setting | Value and place | Source |
|---|---|---|
| Application name | `serviceforge-backend` | `backend/src/main/resources/application.properties:1` |
| Server port | 8080 | `backend/src/main/resources/application.properties:2` |
| `serviceforge.cors.allowed-origin` | `http://localhost:4200`, defined but not read by any code; the literal in `ServiceForgeApplication` applies | `backend/src/main/resources/application.properties:5`, `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:22` |
| Frontend API base URL | hard-coded `http://localhost:8080/api` | `frontend/src/environments/environment.ts:3` |
| MCP backend URL | environment variable `SERVICEFORGE_BASE_URL`, default `http://localhost:8080` | `dispatcher-mcp/src/index.ts:9` |
| MCP time limit and size limits | 5000 ms; catalogue 100 parts; brief under 2048 bytes | `dispatcher-mcp/src/backend.ts:53`, `dispatcher-mcp/src/index.ts:100`, `dispatcher-mcp/src/index.ts:128` |
| Hold duration and travel buffer | 15 minutes and 45 minutes, as constants in code | `backend/src/main/java/com/serviceforge/service/ReservationService.java:32`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:29` |
| Profiles, secrets and feature flags | Not found in source code (searched: `spring.profiles`, `@Profile` in `backend/src`; only the three properties above) | `backend/src/main/resources/application.properties:1-5` |

## Traceability

No diagram; every row carries its source or the search that backs an absence.

## Open questions

- Status and body of a Bean Validation failure on `POST /api/jobs`: NEEDS-EVIDENCE.
- Any target for latency, availability, throughput, recovery, logging or coverage: NEEDS-EVIDENCE (`modernization/scan/nfr-baseline.md:27-33`).
