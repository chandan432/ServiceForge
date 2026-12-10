# 00 Index

Status: draft

## Summary

As-is C4 architecture of the frozen checkpoint `legacy-frozen-v1`: three containers (`Backend API`, `Frontend SPA`, `Dispatcher MCP Server`), 45 production files and 1889 lines (`modernization/scan/source-inventory-raw.md:25`), a tier-1 AST graph with 237 nodes and 481 edges (EXTRACTED 379, INFERRED 70, AMBIGUOUS 32; `modernization/analyse/code-graph-raw.md:5-10`) and 31 entry points (`modernization/analyse/code-graph-raw.md:12`). State is in memory only (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:22-27`). Scan headline carried unchanged: 67 dependency CVEs (4 critical, 20 high, 38 moderate, 5 low), SAST 0, secrets 0 (regex-fallback), PII 19 (`modernization/scan/cve-sast-secrets-report-raw.md:7`, `modernization/scan/cve-sast-secrets-report-raw.md:81`, `modernization/scan/cve-sast-secrets-report-raw.md:86`, `modernization/scan/cve-sast-secrets-report-raw.md:91`).

## Sections

| File | Section | One-line summary | Status |
|---|---|---|---|
| `01-business.md` | Business | Twelve capabilities (F-1 to F-12), actors, rules that shape the design | draft |
| `02-context.md` | System context (C4 L1) | Dispatcher and MCP host around one system; no external systems called | draft |
| `03-containers.md` | Containers (C4 L2) | Three containers, one in-memory store, HTTP/JSON and stdio | draft |
| `04-components.md` | Components (C4 L3) | Backend layers, Angular module and services, MCP two-file server; build and test commands | draft |
| `05-tech-stack.md` | Technology | Java 17, Spring Boot 3.2.5, Angular 17.3, Node >=20, MCP SDK, with versions | draft |
| `06-security.md` | Security | 67 CVEs listed, SAST/secrets 0, no authentication, mock identities | draft |
| `07-data.md` | Data | Entities, in-memory store, two consistency boundaries, PII-01 to PII-04 | draft |
| `08-cicd.md` | CI/CD | `Not found in source code`; local build tooling and un-wired tests | draft |
| `09-cross-cutting.md` | Cross-cutting | Errors, no logging, validation, locking, configuration | draft |

## Component glossary

Names below are used verbatim in every section. Where two classes share a simple name, the container is part of the name.

### Containers

| Name | Kind | Source |
|---|---|---|
| `Backend API` | container (Spring Boot, port 8080) | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:9-14`, `backend/src/main/resources/application.properties:2` |
| `Frontend SPA` | container (Angular) | `frontend/src/main.ts:1-5`, `frontend/src/app/app.module.ts:10-23` |
| `Dispatcher MCP Server` | container (Node, stdio) | `dispatcher-mcp/src/index.ts:9-10`, `dispatcher-mcp/src/index.ts:166` |
| `MockDataStore` | in-memory data store inside `Backend API` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:26-27` |

### Actors

| Name | Kind | Source |
|---|---|---|
| `Dispatcher (browser user)` | person | `frontend/src/app/app.component.html:1-6` |
| `MCP host (AI assistant)` | external client | `dispatcher-mcp/src/index.ts:166` |

### Backend API components

| Name | Kind | Source |
|---|---|---|
| `ServiceForgeApplication` | application root, CORS bean | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:9-26` |
| `JobController` | REST controller `/api/jobs` | `backend/src/main/java/com/serviceforge/controller/JobController.java:21-23` |
| `TechnicianController` | REST controller `/api/technicians` | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:15-16` |
| `ReservationController` | REST controller `/api/parts`, `/api/reservations` | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:25` |
| `TechnicianAvailabilityService` | service | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:19` |
| `ReservationService (backend)` | service | `backend/src/main/java/com/serviceforge/service/ReservationService.java:30-31` |
| `ReservationCritic` | component | `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:12` |
| `ApiError` | DTO | `backend/src/main/java/com/serviceforge/dto/ApiError.java:3-14` |
| `ReservationException` | exception | `backend/src/main/java/com/serviceforge/service/ReservationException.java:5-16` |
| `InvalidBookingException` | exception | `backend/src/main/java/com/serviceforge/service/InvalidBookingException.java:3-7` |
| `Technician`, `Job`, `Part`, `Reservation` | model | `backend/src/main/java/com/serviceforge/model/Technician.java:5-46`, `backend/src/main/java/com/serviceforge/model/Job.java:5-62`, `backend/src/main/java/com/serviceforge/model/Part.java:3`, `backend/src/main/java/com/serviceforge/model/Reservation.java:5-11` |
| `InventoryState`, `RequestResult`, `BatchRequestResult` | records nested in `MockDataStore` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:32-47` |

### Frontend SPA components

| Name | Kind | Source |
|---|---|---|
| `AppModule` | Angular module | `frontend/src/app/app.module.ts:10-24` |
| `AppComponent` | component `app-root` | `frontend/src/app/app.component.ts:8-10` |
| `TechnicianCalendarComponent` | component `app-technician-calendar` | `frontend/src/app/technician-calendar/technician-calendar.component.ts:11` |
| `PartsReservationComponent` | component `app-parts-reservation` | `frontend/src/app/parts-reservation/parts-reservation.component.ts:10` |
| `TechnicianService` | HTTP service | `frontend/src/app/services/technician.service.ts:15-25` |
| `ReservationService (frontend)` | HTTP service | `frontend/src/app/services/reservation.service.ts:13-31` |

### Dispatcher MCP Server components

| Name | Kind | Source |
|---|---|---|
| `index.ts` | MCP registrations: tools `get_technician_availability`, `get_part_stock`, `reserve_part_for_job`; resources `parts-catalogue`, `dispatch-brief`; prompt `prep-job-dispatch` | `dispatcher-mcp/src/index.ts:39`, `dispatcher-mcp/src/index.ts:71`, `dispatcher-mcp/src/index.ts:81`, `dispatcher-mcp/src/index.ts:93`, `dispatcher-mcp/src/index.ts:105`, `dispatcher-mcp/src/index.ts:153` |
| `Backend (backend.ts)` | HTTP client class `Backend` | `dispatcher-mcp/src/backend.ts:36-99` |
| `BackendError` | error class | `dispatcher-mcp/src/backend.ts:30-34` |

## Traceability

| Element | Source | Evidence |
|---|---|---|
| Section list | `modernization/README.md:41` | the nine sections of Phase 4 |
| Capability ids F-1 to F-12 | `modernization/specify/functional-requirements.md:9-26` | feature index |
| Graph counts | `modernization/analyse/code-graph-raw.md:7-13` | stats block |
| Glossary rows | the Source column of each row | one citation per name |

## Open questions

- Scope decision gate is PENDING (`modernization/specify/functional-requirements.md:7`); the sections assume scope `full`.
- Items marked NEEDS-EVIDENCE are listed at the end of sections 01, 06, 07 and 09.

## Suspected injection

None found in the sources read for this phase. Comments read describe behaviour only (for example `backend/src/main/java/com/serviceforge/service/ReservationService.java:33`). The MCP prompt text instructs the assistant (`dispatcher-mcp/src/index.ts:157-163`); it is product behaviour documented in F-9, not an instruction to this agent, and was not followed.
