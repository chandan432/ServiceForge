# Bounded context: Scheduling (technician availability and job booking)

Status: draft. Evidence tier: tier-1 (`modernization/analyse/code-graph-raw.md:5`).

## Responsibility

Lets a dispatcher see technicians, see a technician's jobs, check which jobs conflict with a candidate job, and book a new job without overlapping another one for the same technician once a 45-minute travel buffer is added (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:29`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:75-78`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:85-109`). The boundary is the `synchronized (dataStore)` block in `bookJob` (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:94-109`); the graph shows its module edges are `controller` to `service` to `data` with no edge from `service.TechnicianAvailabilityService` to any inventory type (module table in `modernization/analyse/code-graph-raw.md:526-533`; per-method edges at `modernization/analyse/code-graph-raw.md:398-423`).

## Owned types and data

| Item | Kind | Evidence |
|---|---|---|
| `Technician` | entity | `backend/src/main/java/com/serviceforge/model/Technician.java:5-46` |
| `Job` | entity | `backend/src/main/java/com/serviceforge/model/Job.java:5-62` |
| `JobStatus` | enum | `backend/src/main/java/com/serviceforge/model/JobStatus.java:3-7` |
| `BookJobRequest` | request DTO | `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:8-22` |
| `JobAvailability`, `JobAvailability.Conflict` | response DTOs | `backend/src/main/java/com/serviceforge/dto/JobAvailability.java:6-7` |
| `InvalidBookingException` | exception | `backend/src/main/java/com/serviceforge/service/InvalidBookingException.java:3-7` |
| `technicians`, `jobs`, `jobIdSequence` | state inside `MockDataStore` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:29-31` |
| `TechnicianAvailabilityService` | service | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:19-111` |
| Angular `TechnicianCalendarComponent`, `TechnicianService`, `Technician` and `Job` interfaces | UI | `frontend/src/app/technician-calendar/technician-calendar.component.ts:11-75`, `frontend/src/app/services/technician.service.ts:8-26`, `frontend/src/app/models/technician.model.ts:1-6`, `frontend/src/app/models/job.model.ts:3-19` |

## Public surface

| Surface | Handler | Evidence |
|---|---|---|
| `GET /api/technicians` | `TechnicianController#getAllTechnicians` | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:25-28` |
| `GET /api/technicians/{id}` (404 `ApiError` if missing) | `getTechnician` | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:30-35` |
| `GET /api/technicians/{id}/jobs` | `getJobsForTechnician` | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:37-44` |
| `GET /api/jobs` (SCHEDULED only) | `JobController#getScheduledJobs` | `backend/src/main/java/com/serviceforge/controller/JobController.java:31-34`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:49-54` |
| `GET /api/jobs/{id}` | `getJob` | `backend/src/main/java/com/serviceforge/controller/JobController.java:36-41` |
| `GET /api/jobs/{id}/availability/{technicianId}` | `availability` | `backend/src/main/java/com/serviceforge/controller/JobController.java:43-60` |
| `POST /api/jobs` (201 on success) | `bookJob` | `backend/src/main/java/com/serviceforge/controller/JobController.java:62-79` |
| UI: technician picker, job list sorted by start time, booking form | `TechnicianCalendarComponent` | `frontend/src/app/technician-calendar/technician-calendar.component.ts:24-74`, template wiring `frontend/src/app/technician-calendar/technician-calendar.component.html:5`, `frontend/src/app/technician-calendar/technician-calendar.component.html:43` |

The calendar UI does not send `requiredSkill` (`frontend/src/app/technician-calendar/technician-calendar.component.ts:55-60`), so UI-booked jobs have a null skill.

## Dependencies on other contexts

- **Parts Reservation reads this context's jobs.** `ReservationService` calls `store.getAllJobs()` (`backend/src/main/java/com/serviceforge/service/ReservationService.java:183`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:295`) and reads `Job.getStatus()` (`backend/src/main/java/com/serviceforge/service/ReservationService.java:95`). Scheduling itself has no dependency on Parts Reservation: `TechnicianAvailabilityService` imports only `MockDataStore`, `Job`, `JobStatus`, `Technician` (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:3-7`).
- **Shared store and error DTO.** It shares `MockDataStore` (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:31-35`) and `ApiError` (`backend/src/main/java/com/serviceforge/controller/JobController.java:40`) with the other context; see `context-map.md`.
- **Consumed by the Dispatcher MCP context** over HTTP (`modernization/analyse/code-graph-raw.md:511-514`).

## Notes on behaviour not enforced here

- A job's `requiredSkill` is stored but `bookJob` never compares it with `Technician.skills` (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:85-109`). Only the MCP server matches skills (`dispatcher-mcp/src/index.ts:50`, `dispatcher-mcp/src/index.ts:59`).
- `conflictsForJob` excludes the job itself from its own conflict list (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:69`) and applies no status filter, so completed or cancelled jobs would also conflict. `bookJob` likewise applies no status filter (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:95-98`).
