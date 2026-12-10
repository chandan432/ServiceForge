# 04 Components

Status: draft

## Summary

C4 level 3 for each container. The `Backend API` is package-by-layer (`controller`, `service`, `data`, `dto`, `model`; `modernization/scan/technology-context.md:18`) with constructor injection only. The `Frontend SPA` is one `AppModule` declaring `AppComponent`, `TechnicianCalendarComponent` and `PartsReservationComponent`, with two HTTP services. The `Dispatcher MCP Server` is two files: `index.ts` (registrations) and `backend.ts` (`Backend` client). Edge confidence labels follow the tier-1 AST graph (`modernization/analyse/code-graph-raw.md:5`): EXTRACTED 379, INFERRED 70, AMBIGUOUS 32 across the whole graph (`modernization/analyse/code-graph-raw.md:10`); 17 unresolved dispatch points are listed there (`modernization/analyse/code-graph-raw.md:653-673`) and none is used below.

## Backend API components

```mermaid
flowchart TB
  JC["JobController<br/>/api/jobs"]
  TC["TechnicianController<br/>/api/technicians"]
  RC["ReservationController<br/>/api/parts, /api/reservations"]
  TAS["TechnicianAvailabilityService"]
  RS["ReservationService (backend)"]
  RCR["ReservationCritic"]
  MDS[("MockDataStore")]
  SFA["ServiceForgeApplication<br/>CORS config"]
  JC -->|"DI, EXTRACTED"| TAS
  TC -->|"DI, EXTRACTED"| TAS
  RC -->|"DI, EXTRACTED"| RS
  RS -->|"DI, EXTRACTED"| MDS
  RS -->|"DI, EXTRACTED"| RCR
  TAS -->|"DI, EXTRACTED"| MDS
```

### Backend responsibilities

| Component | Responsibility | Source |
|---|---|---|
| JobController | `GET /api/jobs`, `GET /api/jobs/{id}`, `GET /api/jobs/{id}/availability/{technicianId}`, `POST /api/jobs` (maps `InvalidBookingException`, `IllegalArgumentException`, `IllegalStateException` to 400/404/409 `ApiError`) | `backend/src/main/java/com/serviceforge/controller/JobController.java:31-79` |
| TechnicianController | `GET /api/technicians`, `/{id}`, `/{id}/jobs` | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:25-42` |
| ReservationController | `GET /api/parts`, `/api/parts/{sku}`, `/api/jobs/{jobId}/reservations`, `POST /api/reservations`, `/batch`, `/{id}/confirm`, `/{id}/release`; hand-parses JSON bodies; two `@ExceptionHandler`s | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:33-117` |
| TechnicianAvailabilityService | read access to technicians and jobs, the 45-minute conflict predicate, atomic `bookJob` | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:29`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:37-109` |
| ReservationService (backend) | catalogue, holds (single, batch), confirm, release, lazy expiry, idempotency, all under `synchronized (store)` | `backend/src/main/java/com/serviceforge/service/ReservationService.java:44-248` |
| ReservationCritic | local confirmation check; does not read `notes` | `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:11-20` |
| MockDataStore | holds technicians, jobs, job id sequence and the immutable `InventoryState`; seeds on `@PostConstruct` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:29-31`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:49-81` |
| ServiceForgeApplication | boots Spring and registers CORS for `/api/**` | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:12-26` |
| `ApiError`, `ReservationException`, `InvalidBookingException` | error carriers | `backend/src/main/java/com/serviceforge/dto/ApiError.java:3-14`, `backend/src/main/java/com/serviceforge/service/ReservationException.java:5-16`, `backend/src/main/java/com/serviceforge/service/InvalidBookingException.java:3-7` |
| Packages `com.serviceforge.model`, `com.serviceforge.dto` | entities and request/response types (listed in `07-data.md`) | `backend/src/main/java/com/serviceforge/model/Job.java:5-62`, `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:8-22` |

Module edge counts (service to data 72, service to model 79, controller to service 26, and so on) are in `modernization/analyse/code-graph-raw.md:524-545`. `TechnicianAvailabilityService#bookJob/4` and `Job#setStatus/1` have no production caller (`modernization/specify/functional-requirements.md:476-477`).

## Frontend SPA components

```mermaid
flowchart TB
  AM["AppModule"]
  AC["AppComponent"]
  TCC["TechnicianCalendarComponent"]
  PRC["PartsReservationComponent"]
  TS["TechnicianService"]
  RSF["ReservationService (frontend)"]
  AM -->|"declares, EXTRACTED"| AC
  AM -->|"declares, EXTRACTED"| TCC
  AM -->|"declares, EXTRACTED"| PRC
  AC -->|"template, EXTRACTED"| TCC
  AC -->|"template, EXTRACTED"| PRC
  TCC -->|"DI, INFERRED"| TS
  PRC -->|"DI, INFERRED"| RSF
  TS -->|"HTTP, INFERRED"| BAPI["Backend API"]
  RSF -->|"HTTP, INFERRED"| BAPI
```

Models mirrored from the backend: `frontend/src/app/models/job.model.ts:3-11`, `frontend/src/app/models/technician.model.ts:1-6`, `frontend/src/app/models/reservation.model.ts:3-20`. The frontend has no screen for the batch endpoint or the three job read endpoints (`modernization/specify/functional-requirements.md:104`, `modernization/specify/functional-requirements.md:166`).

## Dispatcher MCP Server components

```mermaid
flowchart TB
  IDX["index.ts<br/>3 tools, 2 resources, 1 prompt"]
  BE["Backend (backend.ts)"]
  BER["BackendError"]
  BAPI["Backend API"]
  IDX -->|"uses, EXTRACTED"| BE
  IDX -->|"uses, EXTRACTED"| BER
  BE -->|"instantiates, EXTRACTED"| BER
  BE -->|"HTTP, INFERRED"| BAPI
```

## Traceability

One table per diagram above: backend diagram, frontend diagram, MCP diagram.

### Traceability (backend diagram)

| Element | Source | Evidence |
|---|---|---|
| JobController | `backend/src/main/java/com/serviceforge/controller/JobController.java:21-23` | `@RestController`, `@RequestMapping("/api/jobs")` |
| TechnicianController | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:15-16` | `@RestController`, `/api/technicians` |
| ReservationController | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:25` | `@RestController`; routes at lines 33, 38, 43, 48, 62, 83, 88 (`modernization/analyse/code-graph-raw.md:24-30`) |
| TechnicianAvailabilityService | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:19` | `@Service` |
| ReservationService (backend) | `backend/src/main/java/com/serviceforge/service/ReservationService.java:30-42` | `@Service`, constructor takes store and critic |
| ReservationCritic | `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:12-20` | `@Component`, `passes/3` |
| MockDataStore | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:26-27` | `@Component` |
| ServiceForgeApplication | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:9-26` | `@SpringBootApplication` and the CORS bean |
| JobController to TechnicianAvailabilityService | `backend/src/main/java/com/serviceforge/controller/JobController.java:27` | EXTRACTED, `modernization/analyse/code-graph-raw.md:424` |
| TechnicianController to TechnicianAvailabilityService | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:21` | EXTRACTED, `modernization/analyse/code-graph-raw.md:426` |
| ReservationController to ReservationService (backend) | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:29` | EXTRACTED, `modernization/analyse/code-graph-raw.md:425` |
| ReservationService (backend) to MockDataStore | `backend/src/main/java/com/serviceforge/service/ReservationService.java:39` | EXTRACTED, `modernization/analyse/code-graph-raw.md:427` |
| ReservationService (backend) to ReservationCritic | `backend/src/main/java/com/serviceforge/service/ReservationService.java:39` | EXTRACTED, `modernization/analyse/code-graph-raw.md:428`; call at `backend/src/main/java/com/serviceforge/service/ReservationService.java:187` (INFERRED) |
| TechnicianAvailabilityService to MockDataStore | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:33` | EXTRACTED, `modernization/analyse/code-graph-raw.md:429` |

### Traceability (frontend diagram)

| Element | Source | Evidence |
|---|---|---|
| AppModule | `frontend/src/app/app.module.ts:10-24` | `@NgModule`, bootstrap `AppComponent` |
| AppComponent | `frontend/src/app/app.component.ts:8-10` | selector `app-root` (`modernization/analyse/code-graph-raw.md:45`) |
| TechnicianCalendarComponent | `frontend/src/app/technician-calendar/technician-calendar.component.ts:11` | selector `app-technician-calendar` (`modernization/analyse/code-graph-raw.md:48`) |
| PartsReservationComponent | `frontend/src/app/parts-reservation/parts-reservation.component.ts:10` | selector `app-parts-reservation` (`modernization/analyse/code-graph-raw.md:47`) |
| TechnicianService | `frontend/src/app/services/technician.service.ts:15-25` | `getTechnicians`, `getJobsForTechnician`, `bookJob` |
| ReservationService (frontend) | `frontend/src/app/services/reservation.service.ts:13-31` | `catalogue`, `forJob`, `reserve`, `confirm`, `release` |
| Backend API | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:9-14` | target container |
| AppModule to AppComponent, TechnicianCalendarComponent, PartsReservationComponent (declares) | `frontend/src/app/app.module.ts:24` | EXTRACTED, `modernization/analyse/code-graph-raw.md:500-502` |
| AppComponent to TechnicianCalendarComponent (template) | `frontend/src/app/app.component.html:4` | EXTRACTED, `modernization/analyse/code-graph-raw.md:491` |
| AppComponent to PartsReservationComponent (template) | `frontend/src/app/app.component.html:5` | EXTRACTED, `modernization/analyse/code-graph-raw.md:492` |
| TechnicianCalendarComponent to TechnicianService | `frontend/src/app/technician-calendar/technician-calendar.component.ts:25` | INFERRED, `modernization/analyse/code-graph-raw.md:472-476` |
| PartsReservationComponent to ReservationService (frontend) | `frontend/src/app/parts-reservation/parts-reservation.component.ts:30` | INFERRED, `modernization/analyse/code-graph-raw.md:454-467` |
| TechnicianService to Backend API | `frontend/src/app/services/technician.service.ts:16` | HTTP INFERRED, `modernization/analyse/code-graph-raw.md:508-510` |
| ReservationService (frontend) to Backend API | `frontend/src/app/services/reservation.service.ts:14` | HTTP INFERRED, `modernization/analyse/code-graph-raw.md:503-507` |

### Traceability (MCP diagram)

| Element | Source | Evidence |
|---|---|---|
| index.ts | `dispatcher-mcp/src/index.ts:39`, `dispatcher-mcp/src/index.ts:71`, `dispatcher-mcp/src/index.ts:81`, `dispatcher-mcp/src/index.ts:93`, `dispatcher-mcp/src/index.ts:105`, `dispatcher-mcp/src/index.ts:153` | tools `get_technician_availability`, `get_part_stock`, `reserve_part_for_job`; resources `parts-catalogue`, `dispatch-brief`; prompt `prep-job-dispatch` |
| Backend (backend.ts) | `dispatcher-mcp/src/backend.ts:36-99` | class `Backend` with `request` |
| BackendError | `dispatcher-mcp/src/backend.ts:30-34` | error class with `code`, `message`, `status` |
| Backend API | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:9-14` | target container |
| index.ts to Backend (backend.ts) | `dispatcher-mcp/src/index.ts:9` | EXTRACTED, `modernization/analyse/code-graph-raw.md:478` |
| index.ts to BackendError | `dispatcher-mcp/src/index.ts:30` | EXTRACTED, `modernization/analyse/code-graph-raw.md:479` |
| Backend (backend.ts) to BackendError | `dispatcher-mcp/src/backend.ts:67-94` | six `new BackendError`, EXTRACTED, `modernization/analyse/code-graph-raw.md:447-452` |
| Backend (backend.ts) to Backend API | `dispatcher-mcp/src/backend.ts:57-63` | HTTP INFERRED, `modernization/analyse/code-graph-raw.md:511-520` |

## Build, lint and test commands that exist

| Container | Build / run | Test | Lint | Source |
|---|---|---|---|---|
| `Backend API` | Maven with `spring-boot-maven-plugin`; Maven wrapper files present | `spring-boot-starter-test` (test scope); six test classes under `backend/src/test/java/com/serviceforge` | Not found in source code (searched: `checkstyle`, `spotless`, `pmd` in `backend/pom.xml`) | `backend/pom.xml:33-37`, `backend/pom.xml:42-45`, `backend/.mvn/wrapper/maven-wrapper.properties:1-19`, `backend/src/test/java/com/serviceforge/controller/JobControllerTest.java:1-32` |
| `Frontend SPA` | `npm start` = `ng serve`; `npm run build` = `ng build` | No `test` script; a standalone file exists at `frontend/test/feature-2-screen.test.cjs:1-90` | Not found in source code (searched: `lint` in `frontend/package.json`, `frontend/angular.json`; `scripts: []` at `frontend/angular.json:22` is a different key) | `frontend/package.json:4-7`, `frontend/angular.json:1-50` |
| `Dispatcher MCP Server` | `npm run build` = `tsc -p tsconfig.json`; `npm start` = `node dist/index.js` | No `test` script; a file exists at `dispatcher-mcp/test/feature-4.test.mjs:1-330` | Not found in source code (searched: `lint` in `dispatcher-mcp/package.json`) | `dispatcher-mcp/package.json:6-9` |

## Open questions

- The graph marks 32 AMBIGUOUS edges, all lambda-parameter calls (`modernization/analyse/code-graph-raw.md:657-673`); none changes the component wiring above.
