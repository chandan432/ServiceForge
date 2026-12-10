# 01 Business

Status: draft

## Summary

ServiceForge at the frozen checkpoint is a field-service dispatch tool with two business areas: **technician scheduling** (list technicians and their jobs, book a job with a 45-minute travel buffer) and **parts reservation** (check stock, hold parts for 15 minutes, confirm or release a hold). A third surface, the **Dispatcher MCP Server**, lets an AI assistant read availability and stock and request a hold. All state is in memory and seeded at start-up (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:22-25`). The capability list comes from `modernization/specify/functional-requirements.md` (F-1 to F-12, 31 entry points mapped, `modernization/specify/functional-requirements.md:9-26`). Evidence tier: tier-1 AST graph (`modernization/analyse/code-graph-raw.md:5`).

## Capabilities

| Id | Capability | Container(s) that deliver it | Reached through |
|---|---|---|---|
| F-1 | View technicians and their schedules | Frontend SPA, Backend API | `TechnicianCalendarComponent`, `TechnicianController` |
| F-2 | Book a job for a technician | Frontend SPA, Backend API | `TechnicianCalendarComponent`, `JobController`, `TechnicianAvailabilityService` |
| F-3 | Review scheduled jobs and technician conflicts | Backend API (no screen) | `JobController` |
| F-4 | Check part stock | Frontend SPA, Backend API | `PartsReservationComponent`, `ReservationController` |
| F-5 | Hold parts for a job (single and batch, idempotent) | Frontend SPA (single only), Backend API | `PartsReservationComponent`, `ReservationController`, `ReservationService (backend)` |
| F-6 | Confirm or release a part hold | Frontend SPA, Backend API | `PartsReservationComponent`, `ReservationService (backend)`, `ReservationCritic` |
| F-7 | Match technicians to a job via the assistant | Dispatcher MCP Server | tool `get_technician_availability` |
| F-8 | Check stock / request a hold via the assistant | Dispatcher MCP Server | tools `get_part_stock`, `reserve_part_for_job` |
| F-9 | Prepare a dispatch via the assistant | Dispatcher MCP Server | resources `parts-catalogue`, `dispatch-brief`; prompt `prep-job-dispatch` |
| F-10 | Connect the assistant to the live system | Dispatcher MCP Server | `Backend (backend.ts)` |
| F-11 | Demo data at start-up and cross-origin access for the browser page | Backend API | `ServiceForgeApplication`, `MockDataStore` |
| F-12 | Open the dispatcher workspace page | Frontend SPA | `AppComponent` |

## Actors

| Actor | What they do | Evidence |
|---|---|---|
| Dispatcher (browser user) | Uses the one page: technician calendar and parts reservation | `frontend/src/app/app.component.html:1-6` |
| MCP host (AI assistant) | Calls three tools, two resources and one prompt over stdio | `dispatcher-mcp/src/index.ts:166` |
| Mock identities `dispatcher` and `admin` | Caller-claimed names that may release any hold; not authentication | `backend/src/main/java/com/serviceforge/service/ReservationService.java:33-35` |

No other role, login, customer portal or technician-facing app is present. Not found in source code (searched: `login`, `role`, `Authentication` in `backend/src/main`, `frontend/src`, `dispatcher-mcp/src`; only the mock names above, `MOCK_ROLES`).

## Business rules that shape the architecture

| Rule (id from `modernization/analyse/business-rules.md`) | Architectural consequence | Evidence |
|---|---|---|
| BR-3/BR-4: jobs of one technician conflict inside a 45-minute buffer | Conflict check lives in `TechnicianAvailabilityService`, not the client | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:29`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:75-78` |
| BR-5: check and insert are one atomic step | In-process lock on the store; single instance only | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:94-109` |
| BR-14/BR-22: holds last 15 minutes and expire lazily on each request | No scheduler; expiry runs inside every `ReservationService (backend)` operation | `backend/src/main/java/com/serviceforge/service/ReservationService.java:32`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:232-248` |
| BR-18/BR-19: request ids are idempotent keys | An idempotency ledger is kept in the store | `backend/src/main/java/com/serviceforge/service/ReservationService.java:84-92`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:32-40` |
| BR-21: batch holds are all or nothing | Inventory is published as one immutable snapshot | `backend/src/main/java/com/serviceforge/service/ReservationService.java:139-169` |
| BR-24: confirmation passes a local critic | `ReservationCritic` is a separate component | `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:14-20` |
| BR-26: only the owner, `dispatcher` or `admin` may release | Authorisation by caller-claimed name | `backend/src/main/java/com/serviceforge/service/ReservationService.java:220-222` |
| BR-32/BR-38: skill matching and the brief live in the MCP server | The backend never compares skills (NR-1) | `dispatcher-mcp/src/index.ts:48-50`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:85-109` |

Statuses `COMPLETED` and `CANCELLED` exist but nothing assigns them (`backend/src/main/java/com/serviceforge/model/JobStatus.java:3-7`; `modernization/analyse/business-rules.md:78`).

## Traceability

No diagram in this section; the tables above carry their own evidence column. Feature ids trace to `modernization/specify/functional-requirements.md:9-26`, and the entry-point coverage to `modernization/specify/functional-requirements.md:432-468`.

## Open questions

- Status and body of a failed `@Valid` booking request: NEEDS-EVIDENCE (`backend/src/main/java/com/serviceforge/controller/JobController.java:63`; no handler in `backend/src/main/java/com/serviceforge/controller/JobController.java:21-80`).
- Which regulation applies to `customerName`: NEEDS-EVIDENCE (`modernization/scan/compliance-map.md:28`).
- Any business SLA (latency, availability, throughput): NEEDS-EVIDENCE (`modernization/scan/nfr-baseline.md:27-29`).
