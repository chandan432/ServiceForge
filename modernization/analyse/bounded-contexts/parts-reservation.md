# Bounded context: Parts Reservation (parts inventory holds)

Status: draft. Evidence tier: tier-1 (`modernization/analyse/code-graph-raw.md:5`).

## Responsibility

Shows the parts catalogue and stock, and lets a user place, confirm and release time-limited holds of parts against a scheduled job. Holds last 15 minutes (`backend/src/main/java/com/serviceforge/service/ReservationService.java:32`), are idempotent per `requestId` (`backend/src/main/java/com/serviceforge/service/ReservationService.java:84-92`), and expire lazily when any operation runs (`backend/src/main/java/com/serviceforge/service/ReservationService.java:232-248`). The transaction boundary is `synchronized (store)` plus a single `publishInventory` of an immutable `InventoryState` (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:49-58`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:110-112`). In the graph, `ReservationService` has 72 module edges into `data` (`modernization/analyse/code-graph-raw.md:531`), and inventory types are touched by no other service.

## Owned types and data

| Item | Kind | Evidence |
|---|---|---|
| `Part` | entity (record) | `backend/src/main/java/com/serviceforge/model/Part.java:3` |
| `Reservation` | entity (record) | `backend/src/main/java/com/serviceforge/model/Reservation.java:5-11` |
| `ReservationStatus` | enum | `backend/src/main/java/com/serviceforge/model/ReservationStatus.java:3-5` |
| `InventoryState`, `RequestResult`, `BatchRequestResult` | state records inside `MockDataStore` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:32-47` |
| `inventory` field | published state | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:50` |
| `ReservePartRequest`, `ReservePartItem`, `ReservePartsRequest`, `ReservationResult`, `BatchReservationResult` | DTOs | `backend/src/main/java/com/serviceforge/dto/ReservePartRequest.java:3-4`, `backend/src/main/java/com/serviceforge/dto/ReservePartItem.java:3`, `backend/src/main/java/com/serviceforge/dto/ReservePartsRequest.java:5-6`, `backend/src/main/java/com/serviceforge/dto/ReservationResult.java:6`, `backend/src/main/java/com/serviceforge/dto/BatchReservationResult.java:5-8` |
| `ReservationService`, `ReservationCritic`, `ReservationException` | service, validator, exception | `backend/src/main/java/com/serviceforge/service/ReservationService.java:30-326`, `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:12-21`, `backend/src/main/java/com/serviceforge/service/ReservationException.java:5-16` |
| Angular `PartsReservationComponent`, `ReservationService`, reservation models | UI | `frontend/src/app/parts-reservation/parts-reservation.component.ts:10-93`, `frontend/src/app/services/reservation.service.ts:8-32`, `frontend/src/app/models/reservation.model.ts:1-34` |

## Public surface

| Surface | Handler | Evidence |
|---|---|---|
| `GET /api/parts` | `catalogue` | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:33-36` |
| `GET /api/parts/{sku}` | `availability` | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:38-41` |
| `GET /api/jobs/{jobId}/reservations` | `reservations` | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:43-46` |
| `POST /api/reservations` (201 created, 200 replay) | `reserve` | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:48-60` |
| `POST /api/reservations/batch` (201 or 200) | `reserveBatch` | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:62-81` |
| `POST /api/reservations/{id}/confirm` | `confirm` | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:83-86` |
| `POST /api/reservations/{id}/release` | `release` | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:88-92` |
| Error mapping: `ReservationException` to its status; malformed body, type mismatch, validation failure to 400 "Invalid request" | exception handlers | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:108-117` |
| UI: parts table, reserve form, per-job reservation list with confirm and release | `PartsReservationComponent` | `frontend/src/app/parts-reservation/parts-reservation.component.ts:25-92`, template bindings `frontend/src/app/parts-reservation/parts-reservation.component.html:12`, `frontend/src/app/parts-reservation/parts-reservation.component.html:39-40` |

Not found in source code: a frontend call to `POST /api/reservations/batch` (searched: `batch` in `frontend/src`) and an MCP tool for batch, confirm or release (searched: `batch`, `confirm`, `release` in `dispatcher-mcp/src`). The batch endpoint is therefore called by no production client.

## Dependencies on other contexts

- **Scheduling (read only).** Reserve and batch require the job to exist and be SCHEDULED (`backend/src/main/java/com/serviceforge/service/ReservationService.java:93`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:95`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:136-137`); `forJob` requires the job to exist (`backend/src/main/java/com/serviceforge/service/ReservationService.java:64`); the critic re-checks `job.getStatus() == SCHEDULED` (`backend/src/main/java/com/serviceforge/service/ReservationCritic.java:17`). The dependency goes through `MockDataStore.getAllJobs()` (`backend/src/main/java/com/serviceforge/service/ReservationService.java:295`), not through the Scheduling service.
- **Shared kernel:** `MockDataStore` monitor and `ApiError` (see `context-map.md`).
- **Consumed by the Dispatcher MCP context** (`reserve_part_for_job`, `get_part_stock`, `parts-catalogue`, and reservations in `dispatch-brief`; `modernization/analyse/code-graph-raw.md:515-520`).
- **Identity:** no authentication; `user` is a request string, and the names `dispatcher` and `admin` act as privileged (`backend/src/main/java/com/serviceforge/service/ReservationService.java:33-35`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:220`).
