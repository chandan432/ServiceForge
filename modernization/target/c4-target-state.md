# C4 target state

Status: draft. Rendered from the same model as `target-architecture.md` §3 and §4; names are identical. Tags: Confirmed fact, Target intention, ASSUMPTION.

## Level 1: System Context

```mermaid
flowchart LR
  D["Dispatcher (browser user)"]
  H["MCP host (AI assistant)"]
  X["External REST callers"]
  SF["ServiceForge target system<br/>Backend API, Frontend SPA, Dispatcher MCP Server"]
  D -->|"HTTPS or HTTP via browser"| SF
  H -->|"MCP over stdio"| SF
  X -->|"HTTP/JSON /api"| SF
```

| Target element | Legacy counterpart | Evidence | Classification |
|---|---|---|---|
| Dispatcher (browser user) | Dispatcher (browser user) | `frontend/src/app/app.component.html:1-6` | Confirmed fact |
| MCP host (AI assistant) | MCP host (AI assistant) | `dispatcher-mcp/src/index.ts:166` | Confirmed fact |
| External REST callers | any caller of the unauthenticated API | `modernization/document/c4-as-is/06-security.md`, "Authentication and authorisation as implemented" | Confirmed fact |
| ServiceForge target system | the three legacy containers | `modernization/document/c4-as-is/03-containers.md`, Summary | Target intention (same boundary, new stack) |

## Level 2: Containers

```mermaid
flowchart LR
  D["Dispatcher (browser user)"]
  H["MCP host (AI assistant)"]
  F["Frontend SPA<br/>React, TypeScript, Vite<br/>owns: component state only"]
  M["Dispatcher MCP Server<br/>Node (ASSUMPTION: 22 LTS line), TypeScript, MCP SDK, zod<br/>owns: nothing"]
  subgraph B["Backend API<br/>Java 21, Spring Boot 3.x, port 8080"]
    S[("MockDataStore<br/>in-memory, one lock")]
  end
  D -->|"browser, static assets"| F
  F -->|"HTTP/JSON /api, CORS origin from property"| B
  H -->|"MCP over stdio"| M
  M -->|"HTTP/JSON, 5000 ms timeout, redirects refused"| B
```

| Target element | Legacy counterpart | Evidence | Classification |
|---|---|---|---|
| `Backend API` | `Backend API` (Java 17, Spring Boot 3.2.5) | `backend/pom.xml:7-12`, `backend/pom.xml:21` | Confirmed fact for the counterpart; Target intention for Java 21 (UP-01) |
| `MockDataStore` | `MockDataStore` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:26-31` | Confirmed fact; kept in memory (UP-03) |
| `Frontend SPA` | `Frontend SPA` (Angular 17.3) | `frontend/package.json:10-17` | Confirmed fact for the counterpart; Target intention for React (UP-02) |
| `Dispatcher MCP Server` | `Dispatcher MCP Server` | `dispatcher-mcp/src/index.ts:10` | Confirmed fact; stack kept (UP-04); the Node 22 line in the diagram is an ASSUMPTION (A-1), engines stay `>=20` (`dispatcher-mcp/package.json:18-20`) |
| Arrow `Frontend SPA` to `Backend API`, HTTP/JSON | same arrow | `frontend/src/app/services/reservation.service.ts:14-30` | Confirmed fact |
| Arrow `Dispatcher MCP Server` to `Backend API`, HTTP/JSON, 5000 ms | same arrow | `dispatcher-mcp/src/backend.ts:53-63` | Confirmed fact |
| Arrow MCP host to `Dispatcher MCP Server`, stdio | same arrow | `dispatcher-mcp/src/index.ts:166` | Confirmed fact |
| Static asset delivery to the browser | the legacy only had `ng serve` (`frontend/package.json:5`); production serving is NEEDS-EVIDENCE | `modernization/document/c4-as-is/03-containers.md`, Open questions | New scope: `npm --prefix frontend run build` emits a static bundle served by a static web server in the `Frontend SPA` image (target-architecture.md §4, "Production static serving", ADR-012); the server product is an ASSUMPTION (A-10) and the host is not fixed (UP-06) |

## Level 3: Components

### `Backend API`

```mermaid
flowchart TB
  JC["JobController<br/>/api/jobs"]
  TC["TechnicianController<br/>/api/technicians"]
  RC["ReservationController<br/>/api/parts, /api/reservations"]
  AE["ApiErrorAdvice"]
  CC["CorsConfig"]
  RL["RequestLogFilter"]
  TAS["TechnicianAvailabilityService"]
  RS["ReservationService"]
  RCR["ReservationCritic"]
  MDS[("MockDataStore")]
  JC -->|"constructor injection"| TAS
  TC -->|"constructor injection"| TAS
  RC -->|"constructor injection"| RS
  RS -->|"constructor injection"| MDS
  RS -->|"constructor injection"| RCR
  TAS -->|"constructor injection"| MDS
  JC -.->|"exceptions"| AE
  RC -.->|"exceptions"| AE
  TC -.->|"exceptions"| AE
```

| Target element | Legacy counterpart | Evidence | Classification |
|---|---|---|---|
| `JobController` | `JobController` | `backend/src/main/java/com/serviceforge/controller/JobController.java:21-79` | Confirmed fact |
| `TechnicianController` | `TechnicianController` | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:15-42` | Confirmed fact |
| `ReservationController` | `ReservationController` | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:25-117` | Confirmed fact |
| `TechnicianAvailabilityService` | `TechnicianAvailabilityService` | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:19-109` | Confirmed fact |
| `ReservationService` | `ReservationService` | `backend/src/main/java/com/serviceforge/service/ReservationService.java:30-248` | Confirmed fact |
| `ReservationCritic` | `ReservationCritic` | `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:11-20` | Confirmed fact |
| `MockDataStore` | `MockDataStore` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:26-81` | Confirmed fact |
| `CorsConfig` | CORS bean inside `ServiceForgeApplication` | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:16-26` | Confirmed fact for the counterpart; Target intention: extracted and reads the property |
| `ApiErrorAdvice` | none: error handling is split between inline catches and two handlers | `modernization/analyse/context-map.md`, "Shared kernel and leaks" 4 | New scope: one central mapping removes the split and the catch-order coupling (`backend/src/main/java/com/serviceforge/controller/JobController.java:72-75`); statuses unchanged |
| `RequestLogFilter` | none (Not found in source code: `Logger`, `slf4j`, `log.` in `backend/src`) | `modernization/scan/nfr-baseline.md`, NFR-15 | New scope: required by guardrail G-4 (ASSUMPTION); additive and outside the `/api` contract |
| Constructor injection arrows | same | `backend/src/main/java/com/serviceforge/service/ReservationService.java:39-42` | Confirmed fact |

Module landing for the Backend API (from `modernization/target/module-scores-raw.md`): `com.serviceforge.controller` to the three controllers and `ApiErrorAdvice`; `com.serviceforge.service` to the two services and `ReservationCritic`; `com.serviceforge.data` to `MockDataStore`; `com.serviceforge.dto` and `com.serviceforge.model` stay leaf packages; `com.serviceforge` to the application class and `CorsConfig`.

### `Frontend SPA`

```mermaid
flowchart TB
  AS["AppShell"]
  TCal["TechnicianCalendar"]
  PR["PartsReservation"]
  TAC["TechnicianApiClient"]
  RAC["ReservationApiClient"]
  AS -->|"renders"| TCal
  AS -->|"renders"| PR
  TCal -->|"calls"| TAC
  PR -->|"calls"| RAC
  TAC -->|"HTTP/JSON"| BAPI["Backend API"]
  RAC -->|"HTTP/JSON"| BAPI
```

| Target element | Legacy counterpart | Evidence | Classification |
|---|---|---|---|
| `AppShell` | `AppComponent` and `AppModule` | `frontend/src/app/app.component.ts:8-10`, `frontend/src/app/app.module.ts:10-24` | Confirmed fact; Target intention: React root replaces the NgModule |
| `TechnicianCalendar` | `TechnicianCalendarComponent` | `frontend/src/app/technician-calendar/technician-calendar.component.ts:11` | Confirmed fact |
| `PartsReservation` | `PartsReservationComponent` | `frontend/src/app/parts-reservation/parts-reservation.component.ts:10` | Confirmed fact |
| `TechnicianApiClient` | `TechnicianService` | `frontend/src/app/services/technician.service.ts:15-25` | Confirmed fact |
| `ReservationApiClient` | `ReservationService` (frontend) | `frontend/src/app/services/reservation.service.ts:13-31` | Confirmed fact |
| Arrows to `Backend API` | HTTP edges | `modernization/analyse/code-graph-raw.md:503-510` | Confirmed fact (INFERRED confidence) |

Module landing: `frontend/src/app` to `AppShell`; `frontend/src/app/technician-calendar` to `TechnicianCalendar`; `frontend/src/app/parts-reservation` to `PartsReservation`; `frontend/src/app/services` to the two clients; `frontend/src/app/models` to shared TypeScript types.

### `Dispatcher MCP Server`

```mermaid
flowchart TB
  MR["McpRegistrations<br/>3 tools, 2 resources, 1 prompt"]
  BC["BackendClient"]
  BE["BackendError"]
  BAPI["Backend API"]
  MR -->|"uses"| BC
  MR -->|"uses"| BE
  BC -->|"throws"| BE
  BC -->|"HTTP/JSON, 5000 ms"| BAPI
```

| Target element | Legacy counterpart | Evidence | Classification |
|---|---|---|---|
| `McpRegistrations` | `index.ts` registrations | `dispatcher-mcp/src/index.ts:39`, `:71`, `:81`, `:93`, `:105`, `:153` | Confirmed fact |
| `BackendClient` | `Backend` class in `backend.ts` | `dispatcher-mcp/src/backend.ts:36-99` | Confirmed fact (renamed to avoid clashing with the container name) |
| `BackendError` | `BackendError` | `dispatcher-mcp/src/backend.ts:30-34` | Confirmed fact |
| Arrow `BackendClient` to `Backend API` | HTTP edge | `dispatcher-mcp/src/backend.ts:57-63` | Confirmed fact (INFERRED confidence) |
