# 07 Data

Status: draft

## Summary

There is **no database**. All state lives in one Spring `@Component`, `MockDataStore`, inside the `Backend API`, seeded at start-up and lost on restart (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:22-27`). It holds two mutable lists (technicians, jobs), a job id counter and an immutable `InventoryState` snapshot (parts, reservations, two idempotency ledgers) replaced as a whole. Two consistency boundaries (schedule and inventory) share one lock, the store instance. Customer name is the one scanner-flagged PII field; four PII flows (PII-01 to PII-04) are carried from `modernization/scan/compliance-map.md`. Not found in source code: any persistence dependency or file or database write (searched: `jdbc`, `jpa`, `repository`, `writeFile` in `backend/pom.xml`, `backend/src/main`, `dispatcher-mcp/src`; `backend/pom.xml:24-38` lists only web, validation and test starters).

## Store and entity diagram

```mermaid
flowchart LR
  MDS[("MockDataStore")]
  T["Technician"]
  J["Job"]
  INV["InventoryState"]
  P["Part"]
  R["Reservation"]
  RR["RequestResult"]
  BRR["BatchRequestResult"]
  MDS -->|"holds list"| T
  MDS -->|"holds list"| J
  MDS -->|"holds snapshot"| INV
  INV -->|"parts by SKU"| P
  INV -->|"reservations by id"| R
  INV -->|"requests by requestId"| RR
  INV -->|"batchRequests by requestId"| BRR
  R -.->|"jobId reference"| J
  J -.->|"technicianId reference"| T
```

## Traceability

| Element | Source | Evidence |
|---|---|---|
| MockDataStore | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:26-31` | component with `technicians`, `jobs`, `jobIdSequence` |
| Technician | `backend/src/main/java/com/serviceforge/model/Technician.java:5-46` | fields `id`, `name`, `region`, `skills` (`backend/src/main/java/com/serviceforge/model/Technician.java:7-10`) |
| Job | `backend/src/main/java/com/serviceforge/model/Job.java:5-62` | fields at `backend/src/main/java/com/serviceforge/model/Job.java:7-13` |
| InventoryState | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:38-47` | record of four maps, each `Map.copyOf` |
| Part | `backend/src/main/java/com/serviceforge/model/Part.java:3` | `sku`, `name`, `availableQuantity` |
| Reservation | `backend/src/main/java/com/serviceforge/model/Reservation.java:5-11` | record, `withStatus` at lines 8-10 |
| RequestResult | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:32` | single-hold ledger entry |
| BatchRequestResult | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:33-37` | batch ledger entry |
| MockDataStore holds Technician, Job (lists) | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:29-30` | `List<Technician>`, `List<Job>` |
| MockDataStore holds InventoryState | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:50` | field `inventory` |
| InventoryState to Part, Reservation, RequestResult, BatchRequestResult | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:38-40` | map type parameters |
| Reservation references Job | `backend/src/main/java/com/serviceforge/model/Reservation.java:5` | `jobId`; a reference only, checked in `backend/src/main/java/com/serviceforge/service/ReservationService.java:93` |
| Job references Technician | `backend/src/main/java/com/serviceforge/model/Job.java:8` | `technicianId` |

## Entities

| Entity | Fields | Notes | Source |
|---|---|---|---|
| Technician | `id` Long, `name`, `region`, `skills` List<String> (never null) | fixed at seed; `setName`, `setRegion` have no production caller | `backend/src/main/java/com/serviceforge/model/Technician.java:7-21`, `modernization/specify/functional-requirements.md:478` |
| Job | `id`, `technicianId`, `customerName`, `startTime`, `endTime` (`LocalDateTime`), `status`, `requiredSkill` (nullable) | status starts SCHEDULED; no code changes it later | `backend/src/main/java/com/serviceforge/model/Job.java:7-13`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:106-107` |
| Part | `sku`, `name`, `availableQuantity` int | seed: `FILTER-01` 10, `BELT-01` 5, `VALVE-01` 0 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:62-65` |
| Reservation | `id` (UUID string), `jobId`, `sku`, `quantity`, `owner`, `requestId`, `createdAt`, `expiresAt` (`Instant`), `notes`, `status` | HELD, CONFIRMED, RELEASED, EXPIRED | `backend/src/main/java/com/serviceforge/model/Reservation.java:5-7`, `backend/src/main/java/com/serviceforge/model/ReservationStatus.java:3-5`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:101` |
| Seed technicians | 1 Jordan Reyes North [HVAC, Electrical]; 2 Priya Nair South [Plumbing, HVAC]; 3 Sam Okafor East [Electrical, Appliance] | | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:66-68` |
| Seed jobs | three SCHEDULED jobs for today: Acme Corp 09:00-11:00 (tech 1, HVAC); Northwind Traders 14:00-15:30 (tech 1, Electrical); Globex 10:00-12:00 (tech 2, Plumbing) | | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:71-81` |

Enumerations: `JobStatus` SCHEDULED, COMPLETED, CANCELLED (`backend/src/main/java/com/serviceforge/model/JobStatus.java:3-7`); `ReservationStatus` HELD, CONFIRMED, RELEASED, EXPIRED. Reservation transitions in code: HELD to CONFIRMED (`backend/src/main/java/com/serviceforge/service/ReservationService.java:198`), HELD to RELEASED, CONFIRMED to RELEASED (`backend/src/main/java/com/serviceforge/service/ReservationService.java:223-226`), HELD to EXPIRED (`backend/src/main/java/com/serviceforge/service/ReservationService.java:238-242`).

DTOs (`ApiError`, `BookJobRequest`, `JobAvailability`, `ReservePartRequest`, `ReservePartItem`, `ReservePartsRequest`, `ReservationResult`, `BatchReservationResult`) are listed with fields in `modernization/analyse/domain-model.md:121-137`. The frontend mirrors Job, Technician, Part, Reservation (`frontend/src/app/models/job.model.ts:3-11`, `frontend/src/app/models/technician.model.ts:1-6`, `frontend/src/app/models/reservation.model.ts:3-20`); the MCP server re-declares them as zod schemas, and its `jobSchema` omits `customerName` (`dispatcher-mcp/src/backend.ts:6-9`).

## Stores and consistency boundaries

| Boundary | Scope | Mechanism | Source |
|---|---|---|---|
| Schedule (A2) | conflict check plus insert of a booking | one `synchronized (dataStore)` block; `save` and `getJobsForTechnician` synchronized on the same store | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:94-109`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:92`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:102` |
| Inventory (A1) | each `ReservationService (backend)` operation | `synchronized (store)`; new `InventoryState` published once via `publishInventory` | `backend/src/main/java/com/serviceforge/service/ReservationService.java:45`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:110-112`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:56-58` |
| Batch hold | all items or none | copies are built and published after every item passes | `backend/src/main/java/com/serviceforge/service/ReservationService.java:139-169` |
| Shared lock | A1 and A2 use the one store monitor, so they are not independent transactions | | `modernization/analyse/domain-model.md:115` |
| Unsynchronized reads | `getAllTechnicians` and `findTechnician`; the technician list is written only in `seed()` | | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:84-90` |
| Re-seeding | `seed()` adds without clearing the lists, so a second call duplicates technicians and jobs | | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:66-81` |
| Scope | single JVM only; no replication, backup or recovery | | `modernization/scan/nfr-baseline.md:20`, `modernization/scan/nfr-baseline.md:30` |

## PII flows (carried from `modernization/scan/compliance-map.md:13-18`)

| Flow | Field | Capture | Storage | Transmission | Source |
|---|---|---|---|---|---|
| PII-01 | Customer name | booking input and `POST /api/jobs` | `Job.customerName` in memory | `201` body of `POST /api/jobs`, `GET /api/jobs`, rendered in the calendar table | `frontend/src/app/technician-calendar/technician-calendar.component.html:33`, `backend/src/main/java/com/serviceforge/controller/JobController.java:62-71`, `backend/src/main/java/com/serviceforge/model/Job.java:9`, `frontend/src/app/technician-calendar/technician-calendar.component.html:21` |
| PII-02 | Customer name via MCP | read only; `jobSchema` lists no `customerName`; runtime drop of unknown keys is not verified: NEEDS-EVIDENCE | none | MCP host if at all | `dispatcher-mcp/src/backend.ts:6-9` |
| PII-03 | Technician name | seed data only; no capture endpoint | in memory | `GET /api/technicians`, MCP availability output and dispatch brief | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:66-68`, `dispatcher-mcp/src/index.ts:15`, `dispatcher-mcp/src/index.ts:59`, `dispatcher-mcp/src/index.ts:137` |
| PII-04 | Reservation user / owner (free-text identity) | `user` on hold and release | `Reservation.owner` in memory | reservation JSON and MCP tool output | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:57`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:101-103`, `dispatcher-mcp/src/backend.ts:19`, `dispatcher-mcp/src/index.ts:88` |

No logger exists in backend production code, so none of these fields is written to logs by source found (`modernization/scan/compliance-map.md:20`). Every flow is exposed to any REST caller because there is no authentication (`backend/pom.xml:24-38`).

## Open questions

- Retention, deletion and erasure of `customerName`: Not found in source code (searched: `delete`, `remove`, `DeleteMapping` in `backend/src/main`; there is no job delete endpoint, only the GET and POST mappings of `JobController`, `backend/src/main/java/com/serviceforge/controller/JobController.java:31-62`).
- Applicable regulation: NEEDS-EVIDENCE (`modernization/scan/compliance-map.md:28`).
- Exact response when Bean Validation rejects a booking: NEEDS-EVIDENCE (`backend/src/main/java/com/serviceforge/controller/JobController.java:63`).
