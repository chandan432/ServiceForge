# Compliance Map

Status: locked

## Method

Started from the 19 `PII` findings of the regex-fallback scanner in `modernization/scan/cve-sast-secrets-report-raw.md` (rule "person or address field", all on `customerName`). Followed the identifier by reading `BookJobRequest`, `Job`, `JobController`, `TechnicianAvailabilityService`, `MockDataStore`, the frontend component and the MCP schemas. The code graph (`modernization/analyse/code-graph-raw.md`) does not exist yet in Phase 1; evidence is tier-1 direct reading plus regex. Also considered, not scanner-flagged: technician `name` and reservation `user`/`owner`.

## PII fields

Flow of each field: capture -> storage -> transmission.

| Flow ID | Field | Capture point | Storage | Transmission | Exposed to |
|---|---|---|---|---|---|
| PII-01 | Customer name (`customerName`) | UI input `frontend/src/app/technician-calendar/technician-calendar.component.html:33`, sent at `frontend/src/app/technician-calendar/technician-calendar.component.ts:57`; API entry `POST /api/jobs` at `backend/src/main/java/com/serviceforge/controller/JobController.java:62-70`, validated `@NotBlank` at `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:13-14` | Held in `Job.customerName` (`backend/src/main/java/com/serviceforge/model/Job.java:9`), saved via `dataStore.save(job)` at `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:106-108`; in-memory only (seeded values e.g. company names at `backend/src/main/java/com/serviceforge/data/MockDataStore.java:71-79`) | Returned in the `201` body of `POST /api/jobs` (`backend/src/main/java/com/serviceforge/controller/JobController.java:71`) and in `GET /api/jobs` (`backend/src/main/java/com/serviceforge/controller/JobController.java:31-34`); rendered at `frontend/src/app/technician-calendar/technician-calendar.component.html:21` | Any caller of the REST API (no authentication in `backend/pom.xml:24-38`); CORS origin `http://localhost:4200` only restricts browsers (`backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:21-23`) |
| PII-02 | Customer name via MCP | Not captured by MCP; only read | Not stored by MCP (no persistence in `dispatcher-mcp/src/index.ts`) | MCP `jobSchema` lists no `customerName` (`dispatcher-mcp/src/backend.ts:6-9`); zod object parsing drops unknown keys by default, so it is not forwarded through the tools. Not verified at runtime: NEEDS-EVIDENCE | MCP host / model, if at all |
| PII-03 | Technician name (a person's name; not scanner-flagged) | Seed data only: `backend/src/main/java/com/serviceforge/data/MockDataStore.java:66-68`; no capture endpoint found (`TechnicianController` has only GET mappings, `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:25-37`) | `in-memory only` | `GET /api/technicians`; MCP `get_technician_availability` returns `name` (`dispatcher-mcp/src/index.ts:15`, `dispatcher-mcp/src/index.ts:59`) and dispatch-brief (`dispatcher-mcp/src/index.ts:137`) | Any API caller; MCP host |
| PII-04 | Reservation user / owner (free-text identity) | `POST /api/reservations` `user` field (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:57`); `release` body (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:91`) | `Reservation.owner` in the in-memory inventory state (`backend/src/main/java/com/serviceforge/service/ReservationService.java:101-103`) | Reservation JSON includes `owner` (`dispatcher-mcp/src/backend.ts:19`); MCP tool output returns it (`dispatcher-mcp/src/index.ts:24`, `dispatcher-mcp/src/index.ts:88`) | API callers; MCP host |

Logging: no logger in backend production code (`NFR-15` in `nfr-baseline.md`); the frontend logs only bootstrap errors (`frontend/src/main.ts:5`). No field above is written to logs by source found.

## Flows

Every flow is listed in the table above with ids PII-01 to PII-04. Common properties: no authentication layer (no security dependency at `backend/pom.xml:24-38`); mock roles are caller-claimed (`backend/src/main/java/com/serviceforge/service/ReservationService.java:33-35`); data is in-memory and lost on restart; transport is plain HTTP on localhost (`frontend/src/environments/environment.ts:3`, `dispatcher-mcp/src/index.ts:9`).

## Regulated data not found

Not found in source code (searched: regex-fallback PII rules over `backend/`, `frontend/`, `dispatcher-mcp/`; grep for "email", "phone", "address", "ssn", "card", "payment", "dob" in `backend/src/main`, `frontend/src`, `dispatcher-mcp/src`): no email, phone number, postal address, government id, payment card, health or financial data fields. The scanner reported only the `customerName` rule (19 findings). `customerName` in seed data is a company name (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:71-79`), but the field can hold an individual's name when booked via the API, so it is treated as PII. Which regulation applies (GDPR, CCPA, etc.) is NEEDS-EVIDENCE; the repository declares none.
