# Context map

Status: draft. Evidence tier: tier-1 (`modernization/analyse/code-graph-raw.md:5`). Three contexts, defined by transaction boundary and module edges, not folders; each has its own file under `bounded-contexts/`.

## Contexts

| Context | Owns | Boundary evidence | File |
|---|---|---|---|
| Scheduling | `Technician`, `Job`, `JobStatus`, booking and conflict check | `synchronized (dataStore)` in `bookJob`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:94-109` | `bounded-contexts/scheduling.md` |
| Parts Reservation | `Part`, `Reservation`, `InventoryState`, holds | `synchronized (store)` plus `publishInventory`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:80-114`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:56-58` | `bounded-contexts/parts-reservation.md` |
| Dispatcher integration | MCP tools, resources, prompt, HTTP client | separate process, `dispatcher-mcp/src/index.ts:166` | `bounded-contexts/dispatcher-integration.md` |

The Angular app is split across the first two contexts: `TechnicianCalendarComponent` belongs to Scheduling, `PartsReservationComponent` to Parts Reservation; `AppModule` declares both (`frontend/src/app/app.module.ts:11-15`) and `AppComponent` hosts both through its template (`frontend/src/app/app.component.html:4-5`).

## Relationships

| Upstream | Downstream | Kind | Evidence | Confidence |
|---|---|---|---|---|
| Scheduling | Parts Reservation | Customer/supplier by data read: reservation logic reads jobs and their status from the shared store | `backend/src/main/java/com/serviceforge/service/ReservationService.java:183`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:295`, `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:17` | EXTRACTED call to `store.getAllJobs`, INFERRED as DI (`modernization/analyse/code-graph-raw.md:293`, `modernization/analyse/code-graph-raw.md:386`) |
| Scheduling | Dispatcher integration | Open host service over REST, consumed through a conformist client | `dispatcher-mcp/src/index.ts:46-53`, graph HTTP edges `modernization/analyse/code-graph-raw.md:511-514` | INFERRED (URL match) |
| Parts Reservation | Dispatcher integration | Open host service over REST | `dispatcher-mcp/src/index.ts:77`, `dispatcher-mcp/src/index.ts:87`, `dispatcher-mcp/src/index.ts:97`, `dispatcher-mcp/src/index.ts:133`; graph `modernization/analyse/code-graph-raw.md:515-520` | INFERRED (URL match) |
| Scheduling | Angular calendar | REST via `TechnicianService` | `frontend/src/app/services/technician.service.ts:16-24`, graph `modernization/analyse/code-graph-raw.md:508-510` | INFERRED |
| Parts Reservation | Angular parts screen | REST via `ReservationService` | `frontend/src/app/services/reservation.service.ts:14-30`, graph `modernization/analyse/code-graph-raw.md:503-507` | INFERRED |

The Dispatcher integration context is a conformist: it re-validates payloads against its own zod copies of the backend shapes (`dispatcher-mcp/src/backend.ts:6-28`) and fails with `INVALID_RESPONSE` when they differ (`dispatcher-mcp/src/backend.ts:92-97`). It reads Job and Technician JSON that carries fields the backend DTOs do not name explicitly, such as `skills` and `requiredSkill`, from the model getters (`backend/src/main/java/com/serviceforge/model/Technician.java:43-45`, `backend/src/main/java/com/serviceforge/model/Job.java:59-61`).

## Shared kernel and leaks

1. **`MockDataStore` is a shared kernel and a lock.** Both backend contexts inject it (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:33`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:39`) and both synchronise on the same instance (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:50`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:45`). Inventory state and the job list therefore live in one class (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:29-31`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:50`) and share one `seed()` (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:60-82`).
2. **`ApiError`** is shared by the controllers of both contexts (`backend/src/main/java/com/serviceforge/controller/JobController.java:40`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:110`, `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:34`). It is the highest-degree backend type in the graph (11, `modernization/analyse/code-graph-raw.md:13`).
3. **Leak: `ReservationService` reads `Job` directly** instead of asking Scheduling (`backend/src/main/java/com/serviceforge/service/ReservationService.java:295`). It also holds its own duplicate job-finder (`ReservationService#findJob`) next to `TechnicianAvailabilityService#findJob` (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:57-63`).
4. **Leak: error handling is split.** The `@ExceptionHandler` methods for `ReservationException` and for malformed or invalid bodies sit in `ReservationController` (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:108-117`); `JobController` instead catches exceptions inline by type (`backend/src/main/java/com/serviceforge/controller/JobController.java:72-78`). The two contexts use two different error-translation styles with the same `ApiError` body.
5. **Leak: `IllegalArgumentException` means 404 in Scheduling.** `JobController` maps any `IllegalArgumentException` that is not `InvalidBookingException` to 404 (`backend/src/main/java/com/serviceforge/controller/JobController.java:72-75`), and `InvalidBookingException` extends it (`backend/src/main/java/com/serviceforge/service/InvalidBookingException.java:3`); the order of the catch clauses is what keeps the two apart.
6. **Leak: the CORS origin is hard-coded**, `http://localhost:4200` (`backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:22`), while `application.properties` declares `serviceforge.cors.allowed-origin` (`backend/src/main/resources/application.properties:5`). No Java source reads that property key (search `cors` in `backend/src/main`: only the three lines in `ServiceForgeApplication.java` and the properties file).
7. **Frontend base URL** is a constant in `environment.ts` (`frontend/src/environments/environment.ts:3`), and the MCP base URL is an environment variable (`dispatcher-mcp/src/index.ts:9`); the backend base is not shared configuration.
