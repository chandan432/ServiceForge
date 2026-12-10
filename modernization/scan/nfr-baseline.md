# NFR Baseline

Status: locked

## Method

Searched `backend/`, `frontend/` and `dispatcher-mcp/` (production source only) for literal timeouts, durations, limits, validation bounds and ports. A value is a target only if it exists in the repository; it is cited `path:L`. Anything else is listed under NEEDS-EVIDENCE with the search attempted. No number is estimated.

## Measured targets

| ID | Characteristic | Value found | Evidence |
|---|---|---|---|
| NFR-01 | Part reservation hold duration | 15 minutes (`Duration.ofMinutes(15)`); held reservations expire at `createdAt + 15 min` | `backend/src/main/java/com/serviceforge/service/ReservationService.java:32`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:102-103` |
| NFR-02 | Technician travel buffer between jobs | 45 minutes | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:29`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:75-78` |
| NFR-03 | MCP-to-backend request timeout | 5000 ms (`AbortSignal.timeout(5000)`); redirects rejected (`redirect: "error"`) | `dispatcher-mcp/src/backend.ts:53`, `dispatcher-mcp/src/backend.ts:60` |
| NFR-04 | MCP dispatch-brief size bound | under 2048 bytes (UTF-8) | `dispatcher-mcp/src/index.ts:128` |
| NFR-05 | MCP parts catalogue resource size bound | first 100 parts, with a `truncated` flag | `dispatcher-mcp/src/index.ts:100` |
| NFR-06 | Backend listening port | 8080 | `backend/src/main/resources/application.properties:2` |
| NFR-07 | Reserve quantity upper bound at the MCP tool | 2147483647 (int max) | `dispatcher-mcp/src/index.ts:22` |
| NFR-08 | Concurrency control for inventory and booking | in-process `synchronized (store)` / `synchronized (dataStore)`; single JVM only | `backend/src/main/java/com/serviceforge/service/ReservationService.java:45`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:94` |
| NFR-09 | Idempotency of reservation requests | same `requestId` with identical content returns the original result (HTTP 200 vs 201); different content is 409 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:84-92`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:59` |

## NEEDS-EVIDENCE

| ID | Characteristic | Search attempted | Result |
|---|---|---|---|
| NFR-10 | Response-time / latency target | grep "latency", "timeout", "p95" in `backend/src/main`, `frontend/src`, `dispatcher-mcp/src` | NEEDS-EVIDENCE (only the MCP 5000 ms client timeout, NFR-03, exists) |
| NFR-11 | Availability / uptime target | grep "availability" (matches are technician availability, not uptime) across the three projects | NEEDS-EVIDENCE |
| NFR-12 | Throughput / concurrent-user capacity | searched for rate limits, thread pools, `server.tomcat` in `backend/src/main/resources/application.properties:1-5` | NEEDS-EVIDENCE |
| NFR-13 | RPO / RTO and durability | `backend/pom.xml:24-38` has no persistence dependency; data seeded in memory at `backend/src/main/java/com/serviceforge/data/MockDataStore.java:66-68` | NEEDS-EVIDENCE (state is lost on restart; no recovery target) |
| NFR-14 | Authentication, authorization strength and rate limiting | no Spring Security dependency at `backend/pom.xml:24-38`; user is a caller-supplied string (`backend/src/main/java/com/serviceforge/service/ReservationService.java:33-35`) | NEEDS-EVIDENCE for any target; no security NFR is declared |
| NFR-15 | Logging, metrics and audit requirements | grep "Logger", "log\." in `backend/src/main` found no match; frontend has only `console.error` at `frontend/src/main.ts:5` | Not found in source code; NEEDS-EVIDENCE for any target |
| NFR-16 | Test coverage target | no coverage configuration in `backend/pom.xml:40-47` | NEEDS-EVIDENCE |

## Observed characteristics

- Inventory state is published as an immutable snapshot replaced under a lock (`backend/src/main/java/com/serviceforge/service/ReservationService.java:104-112`); expiry is evaluated lazily on each request, with no background scheduler found (`expireDue` at `backend/src/main/java/com/serviceforge/service/ReservationService.java:232-248`).
- Confirmation re-checks expiry around a "critic" call and fails with 409 when the critic is unavailable (`backend/src/main/java/com/serviceforge/service/ReservationService.java:185-207`).
- Error contract: `ApiError` body with 400/404/409 (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:108-117`, `backend/src/main/java/com/serviceforge/controller/JobController.java:62-79`); 403 on release by a non-owner who is not a mock role (`backend/src/main/java/com/serviceforge/service/ReservationService.java:220-222`).
- CORS is limited to `http://localhost:4200` for `/api/**` (`backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:21-23`); the frontend API base URL is a hard-coded localhost value (`frontend/src/environments/environment.ts:3`).
- Booking input validation: `@NotNull`/`@NotBlank` on `technicianId`, `customerName`, `startTime`, `endTime` (`backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:10-20`); no length bounds are declared.
