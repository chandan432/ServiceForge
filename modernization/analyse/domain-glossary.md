# Domain glossary

Status: draft.

## Terms

| Business term | Code identifier(s) | Where each appears |
|---|---|---|
| Technician | `Technician`, `TechnicianController`, TS `Technician` | `backend/src/main/java/com/serviceforge/model/Technician.java:5`, `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:17`, `frontend/src/app/models/technician.model.ts:1` |
| Skill | `Technician.skills`, `Job.requiredSkill`, `BookJobRequest.requiredSkill` | `backend/src/main/java/com/serviceforge/model/Technician.java:10`, `backend/src/main/java/com/serviceforge/model/Job.java:13`, `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:22` |
| Region | `Technician.region` | `backend/src/main/java/com/serviceforge/model/Technician.java:9` |
| Job (work order, appointment) | `Job`, `JobController`, TS `Job` | `backend/src/main/java/com/serviceforge/model/Job.java:5`, `backend/src/main/java/com/serviceforge/controller/JobController.java:23`, `frontend/src/app/models/job.model.ts:3` |
| Customer | `Job.customerName`, `BookJobRequest.customerName` | `backend/src/main/java/com/serviceforge/model/Job.java:9`, `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:14` |
| Scheduled / completed / cancelled job | `JobStatus.SCHEDULED`, `COMPLETED`, `CANCELLED` | `backend/src/main/java/com/serviceforge/model/JobStatus.java:4-6` |
| Booking a job | `TechnicianAvailabilityService.bookJob`, `JobController.bookJob`, `TechnicianService.bookJob`, `BookJobRequest` | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:85`, `backend/src/main/java/com/serviceforge/controller/JobController.java:63`, `frontend/src/app/services/technician.service.ts:23` |
| Travel buffer | `TRAVEL_BUFFER_MINUTES` (45) | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:29` |
| Scheduling conflict | `conflicts`, `conflictsForJob`, `JobAvailability.Conflict` | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:75`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:66`, `backend/src/main/java/com/serviceforge/dto/JobAvailability.java:7` |
| Availability (of a technician for a job) | `JobAvailability`, `JobController.availability`, MCP `get_technician_availability` | `backend/src/main/java/com/serviceforge/dto/JobAvailability.java:6`, `backend/src/main/java/com/serviceforge/controller/JobController.java:44`, `dispatcher-mcp/src/index.ts:39` |
| Calendar | `TechnicianCalendarComponent` (selector `app-technician-calendar`) | `frontend/src/app/technician-calendar/technician-calendar.component.ts:7`, `frontend/src/app/technician-calendar/technician-calendar.component.ts:11` |
| Part | `Part` (sku, name, availableQuantity) | `backend/src/main/java/com/serviceforge/model/Part.java:3` |
| SKU (part number) | `sku` | `backend/src/main/java/com/serviceforge/model/Part.java:3`, `backend/src/main/java/com/serviceforge/dto/ReservePartItem.java:3` |
| Parts catalogue | `ReservationService.catalogue`, `GET /api/parts`, MCP resource `parts-catalogue` | `backend/src/main/java/com/serviceforge/service/ReservationService.java:44`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:33`, `dispatcher-mcp/src/index.ts:93` |
| Stock / available quantity | `Part.availableQuantity`, `ReservationService.availability`, MCP `get_part_stock` | `backend/src/main/java/com/serviceforge/model/Part.java:3`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:52`, `dispatcher-mcp/src/index.ts:71` |
| Part reservation / hold | `Reservation`, `ReservationService.reserve`, `ReservationController.reserve`, MCP `reserve_part_for_job` | `backend/src/main/java/com/serviceforge/model/Reservation.java:5`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:73`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:49`, `dispatcher-mcp/src/index.ts:81` |
| Hold duration | `HOLD_DURATION` (15 minutes), `Reservation.expiresAt` | `backend/src/main/java/com/serviceforge/service/ReservationService.java:32`, `backend/src/main/java/com/serviceforge/model/Reservation.java:6` |
| Held / confirmed / released / expired | `ReservationStatus.HELD`, `CONFIRMED`, `RELEASED`, `EXPIRED` | `backend/src/main/java/com/serviceforge/model/ReservationStatus.java:4` |
| Reservation owner | `Reservation.owner` (from request `user`) | `backend/src/main/java/com/serviceforge/model/Reservation.java:5`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:102` |
| Mock role (privileged user) | `MOCK_ROLES` (`dispatcher`, `admin`) | `backend/src/main/java/com/serviceforge/service/ReservationService.java:34-35` |
| Request id (idempotency key) | `requestId`, `InventoryState.requests`, `RequestResult` | `backend/src/main/java/com/serviceforge/dto/ReservePartRequest.java:3`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:32`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:39` |
| Batch reservation (several parts for one job) | `ReservePartsRequest`, `ReservePartItem`, `BatchReservationResult`, `BatchRequestResult`, `reserveBatch` | `backend/src/main/java/com/serviceforge/dto/ReservePartsRequest.java:5`, `backend/src/main/java/com/serviceforge/dto/ReservePartItem.java:3`, `backend/src/main/java/com/serviceforge/dto/BatchReservationResult.java:5`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:33`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:119` |
| Original result vs current status | `ReservationResult.originalResult`, `currentStatus` | `backend/src/main/java/com/serviceforge/dto/ReservationResult.java:6` |
| Confirming a hold | `ReservationService.confirm` | `backend/src/main/java/com/serviceforge/service/ReservationService.java:174` |
| Critic (confirmation check) | `ReservationCritic.passes` | `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:14` |
| Releasing a hold | `ReservationService.release`, `publishRelease` | `backend/src/main/java/com/serviceforge/service/ReservationService.java:213`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:250` |
| Expiry of a hold | `expireDue` | `backend/src/main/java/com/serviceforge/service/ReservationService.java:232` |
| Inventory snapshot | `InventoryState`, `publishInventory` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:38`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:56` |
| Notes | `Reservation.notes`, `ReservePartRequest.notes` | `backend/src/main/java/com/serviceforge/model/Reservation.java:7`, `backend/src/main/java/com/serviceforge/dto/ReservePartRequest.java:4` |
| API error body | `ApiError.message` | `backend/src/main/java/com/serviceforge/dto/ApiError.java:5` |
| Dispatch brief | MCP resource `dispatch-brief`, `BriefJob` | `dispatcher-mcp/src/index.ts:105`, `dispatcher-mcp/src/index.ts:121` |
| Dispatch preparation | MCP prompt `prep-job-dispatch` | `dispatcher-mcp/src/index.ts:153` |
| Qualification (skill known or unknown) | `qualification` (values `known` or `unknown`), `skillMatch` | `dispatcher-mcp/src/index.ts:13`, `dispatcher-mcp/src/index.ts:15` |
| Point-in-time check | `pointInTime: true` | `dispatcher-mcp/src/index.ts:18` |
| In-memory store (mock data) | `MockDataStore` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:27` |
| Parts reservation screen | `PartsReservationComponent` (selector `app-parts-reservation`) | `frontend/src/app/parts-reservation/parts-reservation.component.ts:6`, `frontend/src/app/parts-reservation/parts-reservation.component.ts:10` |

## Suspected injection

None found.
