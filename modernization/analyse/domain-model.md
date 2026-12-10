# Domain model

Status: draft

Evidence tier: **tier-1** (tree-sitter AST), as declared in `modernization/analyse/code-graph-raw.md:5`. Every field below was read from the cited declaration; the graph supplied only the type list. There is no database: all state is in-memory and seeded at startup (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:22-25`).

## Entities

Persistence-like state is held in `MockDataStore` (a Spring `@Component`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:26-27`). Its own fields are listed first, then each stored type.

### MockDataStore (the in-memory store; state holder, not a business entity)

| Field | Type | Nullable | Initial value | Declaration |
|---|---|---|---|---|
| `technicians` | `List<Technician>` | no | empty `ArrayList` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:29` |
| `jobs` | `List<Job>` | no | empty `ArrayList` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:30` |
| `jobIdSequence` | `AtomicLong` | no | starts at 1 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:31` |
| `inventory` | `InventoryState` | no | `InventoryState(Map.of(), Map.of(), Map.of(), Map.of())` (all four maps empty) until `seed()` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:50` |

Seed data (applied by `@PostConstruct seed()`): three parts `FILTER-01` qty 10, `BELT-01` qty 5, `VALVE-01` qty 0 (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:62-65`); technicians 1 "Jordan Reyes"/North [HVAC, Electrical], 2 "Priya Nair"/South [Plumbing, HVAC], 3 "Sam Okafor"/East [Electrical, Appliance] (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:66-68`); three SCHEDULED jobs for today (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:71-81`). `technicians` and `jobs` are not reset by a second `seed()` call (they only `add`), which is why the tests call it per fixture; see `backend/src/main/java/com/serviceforge/data/MockDataStore.java:66-81`.

### Technician

Declaration: `backend/src/main/java/com/serviceforge/model/Technician.java:5-46`.

| Field | Type | Nullable | Default / initial | Mutability | Declaration |
|---|---|---|---|---|---|
| `id` | `Long` | not enforced (no check in constructor) | none, supplied by caller | final | `backend/src/main/java/com/serviceforge/model/Technician.java:7` |
| `name` | `String` | not enforced | none | mutable (`setName`) | `backend/src/main/java/com/serviceforge/model/Technician.java:8` |
| `region` | `String` | not enforced | none | mutable (`setRegion`) | `backend/src/main/java/com/serviceforge/model/Technician.java:9` |
| `skills` | `List<String>` | no (`List.copyOf` throws on null) | `List.of()` with the 3-arg constructor | final, immutable copy | `backend/src/main/java/com/serviceforge/model/Technician.java:10`, `backend/src/main/java/com/serviceforge/model/Technician.java:12-21` |

### Job

Declaration: `backend/src/main/java/com/serviceforge/model/Job.java:5-62`.

| Field | Type | Nullable | Default / initial | Mutability | Declaration |
|---|---|---|---|---|---|
| `id` | `Long` | not enforced | assigned from `MockDataStore.nextJobId()` on booking | final | `backend/src/main/java/com/serviceforge/model/Job.java:7` |
| `technicianId` | `Long` | not enforced | none | final | `backend/src/main/java/com/serviceforge/model/Job.java:8` |
| `customerName` | `String` | not enforced | none | final | `backend/src/main/java/com/serviceforge/model/Job.java:9` |
| `startTime` | `LocalDateTime` | not enforced | none | final | `backend/src/main/java/com/serviceforge/model/Job.java:10` |
| `endTime` | `LocalDateTime` | not enforced | none | final | `backend/src/main/java/com/serviceforge/model/Job.java:11` |
| `status` | `JobStatus` | not enforced | `SCHEDULED` when created by `bookJob` (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:106-107`) | mutable (`setStatus`) | `backend/src/main/java/com/serviceforge/model/Job.java:12` |
| `requiredSkill` | `String` | yes | `null` with the 6-arg constructor | final | `backend/src/main/java/com/serviceforge/model/Job.java:13`, `backend/src/main/java/com/serviceforge/model/Job.java:15-18` |

### Part

Record, `backend/src/main/java/com/serviceforge/model/Part.java:3`.

| Field | Type | Nullable | Default | Declaration |
|---|---|---|---|---|
| `sku` | `String` | not enforced | none | `backend/src/main/java/com/serviceforge/model/Part.java:3` |
| `name` | `String` | not enforced | none | `backend/src/main/java/com/serviceforge/model/Part.java:3` |
| `availableQuantity` | `int` | no (primitive) | none | `backend/src/main/java/com/serviceforge/model/Part.java:3` |

### Reservation

Record, `backend/src/main/java/com/serviceforge/model/Reservation.java:5-11`. Immutable; state changes create a copy through `withStatus` (`backend/src/main/java/com/serviceforge/model/Reservation.java:8-10`).

| Field | Type | Nullable | Value set by | Declaration |
|---|---|---|---|---|
| `id` | `String` | no in practice | `UUID.randomUUID().toString()` (`backend/src/main/java/com/serviceforge/service/ReservationService.java:101`) | `backend/src/main/java/com/serviceforge/model/Reservation.java:5` |
| `jobId` | `Long` | no in practice (validated positive) | request | `backend/src/main/java/com/serviceforge/model/Reservation.java:5` |
| `sku` | `String` | no in practice | request | `backend/src/main/java/com/serviceforge/model/Reservation.java:5` |
| `quantity` | `int` | no (primitive) | request, validated positive | `backend/src/main/java/com/serviceforge/model/Reservation.java:5` |
| `owner` | `String` | no in practice | request `user` | `backend/src/main/java/com/serviceforge/model/Reservation.java:5` |
| `requestId` | `String` | no in practice | request | `backend/src/main/java/com/serviceforge/model/Reservation.java:6` |
| `createdAt` | `Instant` | no | `Instant.now()` at hold | `backend/src/main/java/com/serviceforge/model/Reservation.java:6`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:81` |
| `expiresAt` | `Instant` | no | `now.plus(HOLD_DURATION)` | `backend/src/main/java/com/serviceforge/model/Reservation.java:6`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:103` |
| `notes` | `String` | yes | request, optional | `backend/src/main/java/com/serviceforge/model/Reservation.java:7`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:57` |
| `status` | `ReservationStatus` | no | `HELD` at creation | `backend/src/main/java/com/serviceforge/model/Reservation.java:7`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:103` |

### InventoryState (the store's published snapshot)

Record nested in the store, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:38-47`. The compact constructor replaces each map with `Map.copyOf(...)`, so a published state is immutable (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:41-46`).

| Field | Type | Nullable | Declaration |
|---|---|---|---|
| `parts` | `Map<String, Part>` (key = SKU) | no (`Map.copyOf` rejects null) | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:38` |
| `reservations` | `Map<String, Reservation>` (key = reservation id) | no | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:38` |
| `requests` | `Map<String, RequestResult>` (key = requestId, single-part) | no | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:39` |
| `batchRequests` | `Map<String, BatchRequestResult>` (key = requestId, batch) | no | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:40` |

### RequestResult and BatchRequestResult (idempotency ledger entries)

| Record | Field | Type | Nullable | Declaration |
|---|---|---|---|---|
| `RequestResult` | `request` | `ReservePartRequest` | no in practice | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:32` |
| `RequestResult` | `original` | `Reservation` | no in practice | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:32` |
| `BatchRequestResult` | `request` | `ReservePartsRequest` | no in practice | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:33` |
| `BatchRequestResult` | `original` | `List<Reservation>` (copied immutably in the compact constructor) | no | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:33-36` |

### Frontend and MCP mirrors of the entities (not separate entities)

TypeScript interfaces `Job`, `Technician`, `Part`, `Reservation` repeat the backend fields (`frontend/src/app/models/job.model.ts:3-11`, `frontend/src/app/models/technician.model.ts:1-6`, `frontend/src/app/models/reservation.model.ts:3-20`). The MCP server re-declares them as zod schemas (`dispatcher-mcp/src/backend.ts:6-21`). Differences: the frontend `Job.requiredSkill` is `string | null` (`frontend/src/app/models/job.model.ts:10`); the MCP `jobSchema` omits `customerName` (`dispatcher-mcp/src/backend.ts:6-9`).

## Aggregates

Boundaries are transaction and consistency boundaries, not packages.

### A1. Inventory aggregate (parts, reservations, idempotency ledgers)

- **Root / publication point:** `MockDataStore.inventory` replaced only by `publishInventory`, both `synchronized` on the store (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:49-58`).
- **Transaction scope:** every `ReservationService` operation runs its read-modify-publish inside `synchronized (store)`: catalogue (`backend/src/main/java/com/serviceforge/service/ReservationService.java:45`), availability (`backend/src/main/java/com/serviceforge/service/ReservationService.java:54`), forJob (`backend/src/main/java/com/serviceforge/service/ReservationService.java:62`), reserve (`backend/src/main/java/com/serviceforge/service/ReservationService.java:80`), reserveBatch (`backend/src/main/java/com/serviceforge/service/ReservationService.java:121`), confirm (`backend/src/main/java/com/serviceforge/service/ReservationService.java:176`), release (`backend/src/main/java/com/serviceforge/service/ReservationService.java:216`).
- **Single-assignment publish:** a new `InventoryState` is built from copies and published once (`backend/src/main/java/com/serviceforge/service/ReservationService.java:110-112`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:167-169`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:257`). A batch that fails part-way throws before `publishInventory`, so nothing is partially applied (`backend/src/main/java/com/serviceforge/service/ReservationService.java:139-169`).
- **Invariants protected:** (1) stock is decremented when a hold is created and restored on release or expiry (`backend/src/main/java/com/serviceforge/service/ReservationService.java:105`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:241`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:254`); (2) a request id maps to at most one of single-part or batch (`backend/src/main/java/com/serviceforge/service/ReservationService.java:84-86`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:125-127`); (3) a batch is all-or-nothing; (4) a part never goes below the requested quantity check (`backend/src/main/java/com/serviceforge/service/ReservationService.java:96-100`).
- **Reads outside the aggregate:** reserve and confirm read the Job through `store.getAllJobs()` (`backend/src/main/java/com/serviceforge/service/ReservationService.java:295`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:183`). The job is not locked with a separate lock, but both use the same monitor (the store) so the read is consistent with the inventory transaction.

### A2. Schedule aggregate (technicians' jobs)

- **Boundary:** `bookJob` does conflict-check and insert inside one `synchronized (dataStore)` block (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:94-109`); `save` and `getJobsForTechnician` are `synchronized` on the same monitor (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:92`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:102`).
- **Invariant protected:** no two jobs of one technician overlap once each is extended by the 45-minute travel buffer (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:29`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:75-78`).
- **Not protected:** `getAllTechnicians` and `findTechnician` are not synchronized (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:84-90`); the technician list is only written in `seed()`.
- **Shared monitor:** A1 and A2 share one lock (the `MockDataStore` instance), so they are consistent with each other but not independent transactions. The boundary between them is a logical one: inventory transactions never write jobs, and bookings never write inventory (searched: `publishInventory` is called only in `ReservationService`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:112`).

### Job status

No production code changes a job's status after creation. `Job.setStatus` has no caller in `backend/src/main`, `frontend/src` or `dispatcher-mcp/src` (search: `setStatus` in those folders returns only the declaration, `backend/src/main/java/com/serviceforge/model/Job.java:55`). `COMPLETED` and `CANCELLED` can therefore only exist if injected by tests. This is recorded again in `dead-code-analysis.md`.

## Value objects and DTOs

| Type | Kind | Fields (type) | Declaration |
|---|---|---|---|
| `ApiError` | class | `message` (`String`, final) | `backend/src/main/java/com/serviceforge/dto/ApiError.java:3-14` |
| `BookJobRequest` | class, Bean Validation | `technicianId` (`Long`, `@NotNull`), `customerName` (`String`, `@NotBlank`), `startTime` (`LocalDateTime`, `@NotNull`), `endTime` (`LocalDateTime`, `@NotNull`), `requiredSkill` (`String`, optional) | `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:8-22` |
| `JobAvailability` | record | `jobId` (`Long`), `technicianId` (`Long`), `conflicts` (`List<Conflict>`) | `backend/src/main/java/com/serviceforge/dto/JobAvailability.java:6` |
| `JobAvailability.Conflict` | nested record | `jobId` (`Long`), `startTime` (`LocalDateTime`), `endTime` (`LocalDateTime`) | `backend/src/main/java/com/serviceforge/dto/JobAvailability.java:7` |
| `ReservePartRequest` | record | `requestId` (`String`), `jobId` (`Long`), `sku` (`String`), `quantity` (`Integer`), `user` (`String`), `notes` (`String`) | `backend/src/main/java/com/serviceforge/dto/ReservePartRequest.java:3-4` |
| `ReservePartItem` | record | `sku` (`String`), `quantity` (`Integer`) | `backend/src/main/java/com/serviceforge/dto/ReservePartItem.java:3` |
| `ReservePartsRequest` | record | `requestId` (`String`), `jobId` (`Long`), `items` (`List<ReservePartItem>`), `user` (`String`), `notes` (`String`) | `backend/src/main/java/com/serviceforge/dto/ReservePartsRequest.java:5-6` |
| `ReservationResult` | record | `originalResult` (`Reservation`), `currentStatus` (`ReservationStatus`) | `backend/src/main/java/com/serviceforge/dto/ReservationResult.java:6` |
| `BatchReservationResult` | record | `reservations` (`List<ReservationResult>`, copied immutably) | `backend/src/main/java/com/serviceforge/dto/BatchReservationResult.java:5-8` |
| `ReservationService.ReserveOutcome` | nested record (service-internal) | `result` (`ReservationResult`), `created` (`boolean`) | `backend/src/main/java/com/serviceforge/service/ReservationService.java:71` |
| `ReservationService.BatchReserveOutcome` | nested record (service-internal) | `result` (`BatchReservationResult`), `created` (`boolean`) | `backend/src/main/java/com/serviceforge/service/ReservationService.java:117` |
| `ReservationException` | runtime exception | `status` (`HttpStatus`, final) | `backend/src/main/java/com/serviceforge/service/ReservationException.java:5-16` |
| `InvalidBookingException` | runtime exception (extends `IllegalArgumentException`) | none beyond the message | `backend/src/main/java/com/serviceforge/service/InvalidBookingException.java:3-7` |

Frontend request/response shapes: `BookJobRequest` (`technicianId`, `customerName`, `startTime`, `endTime`, optional `requiredSkill`) at `frontend/src/app/models/job.model.ts:13-19`; `ReservePartRequest` (`requestId`, `jobId`, `sku`, `quantity`, `user`, `notes: string | null`) at `frontend/src/app/models/reservation.model.ts:22-29`; `ReservationResult` at `frontend/src/app/models/reservation.model.ts:31-34`. Not found in source code: a frontend type for the batch endpoint or for `JobAvailability` (searched: `batch`, `availability` in `frontend/src`; the only matches are the MCP and backend sides).

MCP-side schemas: `conflictsSchema` (the `JobAvailability` shape), `reservationResultSchema`, `partSchema`, `jobSchema`, `technicianSchema` at `dispatcher-mcp/src/backend.ts:6-28`; tool input `reserveInput` at `dispatcher-mcp/src/index.ts:20-23`; the dispatch-brief shape `BriefJob` at `dispatcher-mcp/src/index.ts:121-125`.

The Part and Reservation records are also used as response bodies (serialised directly by Jackson); they are listed under Entities because the store owns them.

## Enumerations

| Enum | Values | Declaration | Used for |
|---|---|---|---|
| `JobStatus` | `SCHEDULED`, `COMPLETED`, `CANCELLED` | `backend/src/main/java/com/serviceforge/model/JobStatus.java:3-7` | `Job.status`; mirrored in `frontend/src/app/models/job.model.ts:1` and `dispatcher-mcp/src/backend.ts:8` |
| `ReservationStatus` | `HELD`, `CONFIRMED`, `RELEASED`, `EXPIRED` | `backend/src/main/java/com/serviceforge/model/ReservationStatus.java:3-5` | `Reservation.status`; mirrored in `frontend/src/app/models/reservation.model.ts:1` and `dispatcher-mcp/src/backend.ts:16` |

Reservation status transitions found in code: HELD to CONFIRMED (`backend/src/main/java/com/serviceforge/service/ReservationService.java:198`), HELD to RELEASED (`backend/src/main/java/com/serviceforge/service/ReservationService.java:226`), HELD to EXPIRED (`backend/src/main/java/com/serviceforge/service/ReservationService.java:238-242`). A CONFIRMED reservation can also be released (the release branch only short-circuits for RELEASED and EXPIRED, `backend/src/main/java/com/serviceforge/service/ReservationService.java:223-226`) and then returns its quantity to stock (`backend/src/main/java/com/serviceforge/service/ReservationService.java:254`). A CONFIRMED reservation is never expired (`backend/src/main/java/com/serviceforge/service/ReservationService.java:238`).

## Suspected injection

None found. Comments read in the source describe behaviour only (for example `backend/src/main/java/com/serviceforge/service/ReservationService.java:33` "Training identities only").
