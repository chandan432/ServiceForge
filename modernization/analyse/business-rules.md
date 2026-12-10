# Business rules

Status: draft. Every confirmed rule cites the branch that enforces it. Contexts: SCH = Scheduling, PR = Parts Reservation, MCP = Dispatcher integration, UI = Angular screens.

## Rules

### Scheduling

| ID | Context | Rule | Enforcing branch | Error produced |
|---|---|---|---|---|
| BR-1 | SCH | A job's end time must be strictly after its start time. | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:90-92` | `InvalidBookingException("End time must be after start time")` mapped to 400 `ApiError` (`backend/src/main/java/com/serviceforge/controller/JobController.java:72-73`) |
| BR-2 | SCH | A job can only be booked for an existing technician. | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:87-88` | `IllegalArgumentException("No technician with id ...")` mapped to 404 (`backend/src/main/java/com/serviceforge/controller/JobController.java:74-75`) |
| BR-3 | SCH | Two jobs for one technician conflict when each, extended by 45 minutes, overlaps the other: `start < existing.end + 45 min` and `existing.start < end + 45 min`. | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:75-78`, constant `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:29` | none by itself (predicate) |
| BR-4 | SCH | A booking that conflicts with any existing job of the technician is rejected. | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:97-104` | `IllegalStateException("Technician <name> has a conflicting job or travel buffer around <start>")` mapped to 409 (`backend/src/main/java/com/serviceforge/controller/JobController.java:76-77`) |
| BR-5 | SCH | The conflict check and the insert are one atomic step per store, so concurrent bookings cannot both succeed for the same slot. | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:94-109` | n/a |
| BR-6 | SCH | A new job starts `SCHEDULED` and takes the next sequential id. | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:106-107`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:107-109` | n/a |
| BR-7 | SCH | A booking request needs `technicianId`, `customerName` (not blank), `startTime`, `endTime`; `requiredSkill` is optional. | `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:10-22`, trigger `backend/src/main/java/com/serviceforge/controller/JobController.java:63` (`@Valid`) | Bean Validation failure. `JobController` declares no handler for it (`backend/src/main/java/com/serviceforge/controller/JobController.java:21-80`), so the response is whatever the framework produces; NEEDS-EVIDENCE for the exact body and status. |
| BR-8 | SCH | `GET /api/jobs` lists only jobs whose status is SCHEDULED. | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:51-53` | n/a |
| BR-9 | SCH | A job-availability query needs an existing job, an existing technician, and a SCHEDULED job, in that order. | `backend/src/main/java/com/serviceforge/controller/JobController.java:46-54` | 404 "No job with id", 404 "No technician with id", 400 "Job is not scheduled" |
| BR-10 | SCH | Availability for a job lists the technician's other jobs that conflict under BR-3; the job itself is excluded. | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:66-72` | n/a |
| BR-11 | SCH | Technician lookups and technician job lists return 404 for an unknown technician. | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:32-34`, `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:39-41` | 404 `ApiError` |

### Parts Reservation

| ID | Context | Rule | Enforcing branch | Error produced |
|---|---|---|---|---|
| BR-12 | PR | A single reservation needs a request, requestId, positive jobId, sku, user and a positive quantity. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:74-79`, helpers `backend/src/main/java/com/serviceforge/service/ReservationService.java:311-317` | 400, for example "Quantity must be positive", "SKU is required", "Job ID must be positive" |
| BR-13 | PR | Request bodies must be JSON objects with integral `jobId` and `quantity` and text fields of type string; anything else is rejected before the service runs. | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:50-54`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:94-101` | 400 "Invalid request" (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:104-106`) |
| BR-14 | PR | A hold lasts 15 minutes from creation. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:32`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:103` | n/a |
| BR-15 | PR | A reservation can be created only for an existing job that is SCHEDULED, and for an existing part. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:93-95`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:299-303`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:294-297` | 404 "Job not found", 404 "Part not found", 409 "Job is not scheduled" |
| BR-16 | PR | A hold needs enough stock; with zero stock the message says unavailable, otherwise it states available and short quantity. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:96-100` | 409 "Part unavailable; available quantity: 0" or "Insufficient stock; available quantity: n, short quantity: m" |
| BR-17 | PR | Creating a hold removes its quantity from the part's available stock. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:104-105` | n/a |
| BR-18 | PR | A request id is idempotent: replaying the same content returns the original reservation with its current status (HTTP 200, not 201); the same id with different content is rejected. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:87-92`, status choice `backend/src/main/java/com/serviceforge/controller/ReservationController.java:59` | 409 "Request ID was already used with different content" |
| BR-19 | PR | A request id used for a batch cannot be reused for a single reservation, and the reverse. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:84-86`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:125-127` | 409 "Request ID was already used for a batch reservation" / "...single-part reservation" |
| BR-20 | PR | A batch needs requestId, jobId, user, at least one item; each item needs a sku and a positive quantity; a sku may appear only once. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:260-281` | 400 "At least one part item is required", "Quantity for <sku> must be positive", "Duplicate SKU in batch: <sku>" |
| BR-21 | PR | A batch is all or nothing: stock is checked and decremented on working copies and published once; any failing item aborts the whole batch. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:139-169` | 404 "Part not found: <sku>", 409 "Part unavailable for <sku>..." or "Insufficient stock for <sku>..." |
| BR-22 | PR | Holds expire lazily: before each operation, every HELD reservation whose `expiresAt` is not after now becomes EXPIRED and its quantity returns to stock. CONFIRMED reservations are never expired. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:232-248` (condition at `backend/src/main/java/com/serviceforge/service/ReservationService.java:238`) | n/a |
| BR-23 | PR | Confirming an already CONFIRMED reservation is a no-op returning it; only a HELD reservation can otherwise be confirmed. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:180-181` | 409 "Reservation is not held" |
| BR-24 | PR | Confirmation requires the local critic to pass: reservation HELD, job exists and is SCHEDULED, part exists with non-negative stock, quantity positive. | `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:14-20`, call `backend/src/main/java/com/serviceforge/service/ReservationService.java:185-197` | 409 "Reservation critic rejected confirmation"; if the critic throws, 409 "Reservation critic unavailable" |
| BR-25 | PR | A reservation that expired while confirming (before or at the final instant) is not confirmed. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:193-196`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:203-207` | 409 "Reservation has expired" |
| BR-26 | PR | Only the reservation owner, or a caller named `dispatcher` or `admin`, may release it. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:220-222`, roles `backend/src/main/java/com/serviceforge/service/ReservationService.java:34-35` | 403 "User is not authorized to release this reservation" |
| BR-27 | PR | Releasing a RELEASED or EXPIRED reservation is a no-op; otherwise it becomes RELEASED and its quantity returns to stock (also for a CONFIRMED one). | `backend/src/main/java/com/serviceforge/service/ReservationService.java:223-227`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:250-258` | n/a |
| BR-28 | PR | Listing reservations for a job requires a positive id and an existing job; results are ordered by creation time. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:61-67`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:315-317` | 400 "Job ID must be positive", 404 "Job not found" |
| BR-29 | PR | The catalogue is sorted by SKU; a part lookup requires a non-blank SKU. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:47-48`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:53` | 400 "SKU is required" |
| BR-30 | PR | Release needs a non-blank reservation id and user. | `backend/src/main/java/com/serviceforge/service/ReservationService.java:214-215` | 400 "... is required" |

### Dispatcher integration (MCP)

| ID | Context | Rule | Enforcing branch | Error produced |
|---|---|---|---|---|
| BR-31 | MCP | Technician availability is offered only for a SCHEDULED job. | `dispatcher-mcp/src/index.ts:47` | `BackendError INVALID_JOB`, status 400 |
| BR-32 | MCP | Without an explicit technician id, only technicians whose skills include the job's required skill are candidates; a job with no required skill yields no candidates and `qualification: "unknown"`. | `dispatcher-mcp/src/index.ts:48-50`, `dispatcher-mcp/src/index.ts:65` | none (empty list) |
| BR-33 | MCP | A technician is `available` when the backend returns no conflicts; the response must echo the requested job and technician ids. | `dispatcher-mcp/src/index.ts:54-60` | `INVALID_RESPONSE` |
| BR-34 | MCP | `reserve_part_for_job` input is strict: positive integer ids and quantity up to 2147483647, non-blank strings, no extra keys. | `dispatcher-mcp/src/index.ts:20-23`, `dispatcher-mcp/src/backend.ts:3-4` | zod validation failure by the SDK |
| BR-35 | MCP | Each backend call has a 5000 ms timeout; on a write the message says the outcome is unknown and that a retry must reuse the same requestId and content. | `dispatcher-mcp/src/backend.ts:53`, `dispatcher-mcp/src/backend.ts:66-70` | `TIMEOUT` |
| BR-36 | MCP | Redirects are refused and only http(s) base URLs without credentials, query or fragment are accepted. | `dispatcher-mcp/src/backend.ts:45-48`, `dispatcher-mcp/src/backend.ts:61` | startup `Error` |
| BR-37 | MCP | The parts-catalogue resource returns at most 100 parts and flags truncation. | `dispatcher-mcp/src/index.ts:99-101` | n/a |
| BR-38 | MCP | The dispatch-brief covers today's SCHEDULED jobs that overlap 12:00-18:00, only HELD or CONFIRMED reservations, and is cut before its JSON reaches 2048 bytes. | `dispatcher-mcp/src/index.ts:116-118`, `dispatcher-mcp/src/index.ts:134`, `dispatcher-mcp/src/index.ts:128`, `dispatcher-mcp/src/index.ts:140-146` | `INVALID_RESPONSE` if an assigned technician is missing (`dispatcher-mcp/src/index.ts:132`) |

### UI (client-side checks, not authoritative)

| ID | Context | Rule | Enforcing branch | Error produced |
|---|---|---|---|---|
| BR-39 | UI | Booking needs a selected technician, customer name, start and end time before the request is sent. | `frontend/src/app/technician-calendar/technician-calendar.component.ts:50-53` | message "Fill in customer name, start time, and end time." |
| BR-40 | UI | A reserve request needs job, sku, user, request id and quantity at least 1. | `frontend/src/app/parts-reservation/parts-reservation.component.ts:48-51` | message "Enter a job, part, positive quantity, user and request ID." |
| BR-41 | UI | Listing reservations needs a positive job id. | `frontend/src/app/parts-reservation/parts-reservation.component.ts:37-40` | message "Enter a positive job ID." |
| BR-42 | UI | Server error text is shown when present, else a generic message. | `frontend/src/app/parts-reservation/parts-reservation.component.ts:89-92`, `frontend/src/app/technician-calendar/technician-calendar.component.ts:70-72` | n/a |

Count of confirmed rules: 42.

## Rules read from names, not branches

These are INFERRED and are not counted as confirmed.

| ID | Inference | Basis (name or comment) | Status |
|---|---|---|---|
| NR-1 | "A technician's skill must match the job's required skill." | Field names `requiredSkill` and `skills` (`backend/src/main/java/com/serviceforge/model/Job.java:13`, `backend/src/main/java/com/serviceforge/model/Technician.java:10`). No backend branch compares them: `bookJob` never reads `Technician.getSkills` (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:85-109`). Only the MCP server compares (BR-32). | INFERRED, not enforced by the backend |
| NR-2 | "Jobs move through COMPLETED and CANCELLED." | Enum values (`backend/src/main/java/com/serviceforge/model/JobStatus.java:3-7`). No production assignment of those values: `setStatus` has no production caller (`backend/src/main/java/com/serviceforge/model/Job.java:55`). | INFERRED, no transition code |
| NR-3 | "Mock users are not authentication." | Comment `backend/src/main/java/com/serviceforge/service/ReservationService.java:33` ("callers can impersonate these users") and tool description `dispatcher-mcp/src/index.ts:82`. The behaviour is BR-26. | INFERRED intent only |
| NR-4 | "Notes are not interpreted." | Critic comment `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:11`; `ReservationCritic#passes` has no read of `notes()` (`backend/src/main/java/com/serviceforge/service/ReservationCritic.java:14-20`). | INFERRED from a comment, consistent with the code |
| NR-5 | "Region matters for assignment." | Field `Technician.region` (`backend/src/main/java/com/serviceforge/model/Technician.java:9`); no branch reads `getRegion` (`getRegion` has no caller in `backend/src/main`, `frontend/src`, `dispatcher-mcp/src`; the MCP only copies the field, `dispatcher-mcp/src/index.ts:58`). | INFERRED, not enforced |
| NR-6 | "A hold limit or quota per user." | None. Not found in source code (searched `limit`, `quota`, `max(`, `MAX`, case-insensitive, in `backend/src/main`: one match, a comment about travel buffer at `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:25`; the only quantity bound is the MCP's int ceiling at `dispatcher-mcp/src/index.ts:22`). | Not a rule |

## Suspected injection

None found.
