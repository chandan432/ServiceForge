# Functional requirements (feature catalog)

Status: draft. Evidence tier: tier-1 AST graph (`modernization/analyse/code-graph-raw.md:5`). Fidelity mandate: replicate 1:1, invent nothing, drop nothing. Anything unmeasured is `NEEDS-EVIDENCE`.

## Scope reference

Scope decision: **full** (`modernization/specify/scope-decision.md`, gate PENDING). The subject is `backend/`, `frontend/` and `dispatcher-mcp/` at tag `legacy-frozen-v1`: 45 production files, 1889 lines (`modernization/scan/source-inventory-raw.md:25`). 31 entry points (`modernization/analyse/code-graph-raw.md:12`). Modules used in the `Modules:` lines are the packages and folders of the module edges (`modernization/analyse/code-graph-raw.md:522-545`).

## Feature index

| Id | Feature | Entry points mapped |
|---|---|---|
| F-1 | View technicians and their schedules | 5 |
| F-2 | Book a job for a technician | 1 |
| F-3 | Review scheduled jobs and technician conflicts | 3 |
| F-4 | Check part stock | 3 |
| F-5 | Hold parts for a job | 6 |
| F-6 | Confirm or release a part hold | 2 |
| F-7 | Match technicians to a job through the dispatcher assistant | 1 |
| F-8 | Check stock and request a hold through the dispatcher assistant | 2 |
| F-9 | Prepare a dispatch through the dispatcher assistant | 3 |
| F-10 | Connect the dispatcher assistant to the live system | 1 |
| F-11 | Start with demo data and allow the browser page to call the system | 1 |
| F-12 | Open the dispatcher workspace page | 3 |

Total mapped: 31 (5+1+3+3+6+2+1+2+3+1+1+3 = 31).

## Features

### F-1 View technicians and their schedules

Purpose: a dispatcher sees the list of technicians, picks one, and sees that technician's jobs sorted by start time, with a message when there are none. The same data can be fetched by an outside caller as a technician list, one technician, or one technician's jobs.

Modules: `com.serviceforge.controller`, `com.serviceforge.service`, `com.serviceforge.data`, `com.serviceforge.model`, `frontend/src/app/technician-calendar`, `frontend/src/app/services`, `frontend/src/app/models`.

#### Acceptance criteria

| Id | Axis | Criterion |
|---|---|---|
| AC-1.1 | fields | A technician carries `id` (number), `name`, `region` and a list of `skills` (strings); the skills list is never null. |
| AC-1.2 | fields | A job returned for a technician carries `id`, `technicianId`, `customerName`, `startTime`, `endTime`, `status` and `requiredSkill` (nullable). |
| AC-1.3 | validations | Asking for one technician or one technician's jobs with an id that does not exist is refused. |
| AC-1.4 | UI | The screen shows a "Technicians" card with one button per technician labelled `name (region)`; the selected technician's button is bold. |
| AC-1.5 | UI | When the screen opens it loads the technicians and selects the first one. Selecting a technician clears any error message and loads that technician's jobs. |
| AC-1.6 | UI | The selected technician's jobs are shown in a table with the columns Customer, Start, End, Status, sorted by start time; with no jobs the text "No jobs scheduled yet." is shown instead of the table. |
| AC-1.7 | data | Nothing is changed by this feature; technicians are fixed at startup (see F-11) and there is no way to create or edit one. Not found in source code: a technician create or edit endpoint (searched: `PostMapping`, `PutMapping` in `backend/src/main/java/com/serviceforge/controller/TechnicianController.java`; only three `GET` mappings). |
| AC-1.8 | errors | An unknown technician id yields HTTP 404 with a body `{ "message": ... }`. |
| AC-1.9 | rules | The technician list and a technician's job list come from the same in-memory store; a technician's jobs are the jobs whose technician id matches. |

#### Source references

| Claim | Source |
|---|---|
| AC-1.1 | `backend/src/main/java/com/serviceforge/model/Technician.java:7-10`, `backend/src/main/java/com/serviceforge/model/Technician.java:12-21` |
| AC-1.2 | `backend/src/main/java/com/serviceforge/model/Job.java:7-13` |
| AC-1.3, AC-1.8 | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:32-34`, `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:39-41`, `backend/src/main/java/com/serviceforge/dto/ApiError.java:3-14` |
| AC-1.4 | `frontend/src/app/technician-calendar/technician-calendar.component.html:1-11` |
| AC-1.5 | `frontend/src/app/technician-calendar/technician-calendar.component.ts:24-37` |
| AC-1.6 | `frontend/src/app/technician-calendar/technician-calendar.component.html:13-28`, `frontend/src/app/technician-calendar/technician-calendar.component.ts:39-47` |
| AC-1.7 | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:25-37` |
| AC-1.9 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:37-47`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:94` |

### F-2 Book a job for a technician

Purpose: a dispatcher books a customer job in a time slot for one technician. The booking is refused when the slot, widened by a 45-minute travel buffer, collides with that technician's other jobs.

Modules: `com.serviceforge.controller`, `com.serviceforge.dto`, `com.serviceforge.service`, `com.serviceforge.data`, `com.serviceforge.model`, `frontend/src/app/technician-calendar`, `frontend/src/app/services`.

#### Acceptance criteria

| Id | Axis | Criterion |
|---|---|---|
| AC-2.1 | fields | A booking request carries `technicianId` (number), `customerName` (text), `startTime` and `endTime` (local date-times, no zone) and an optional `requiredSkill` (text). |
| AC-2.2 | fields | The screen's booking form has three inputs: customer name, start time and end time (date-time pickers). It has no input for the required skill, so the screen never sends one. |
| AC-2.3 | validations | `technicianId`, `startTime`, `endTime` must be present and `customerName` must not be blank. |
| AC-2.4 | validations | The end time must be strictly after the start time. |
| AC-2.5 | validations | The screen refuses to send when no technician is selected or the customer name, start time or end time is empty, and shows "Fill in customer name, start time, and end time." |
| AC-2.6 | UI | The "Book a new job" card (shown once a technician is selected) has the three inputs and a "Book job" button. On success the three inputs are emptied and the technician's jobs are reloaded. |
| AC-2.7 | data | A successful booking creates a new job with the next sequential id and status SCHEDULED, stored for that technician, and returns it with HTTP 201. |
| AC-2.8 | errors | End not after start: HTTP 400 `{message: "End time must be after start time"}`. Unknown technician: HTTP 404 `{message: "No technician with id <id>"}`. Conflict: HTTP 409 `{message: "Technician <name> has a conflicting job or travel buffer around <start>"}`. |
| AC-2.9 | errors | Status and body of a failure of the field checks in AC-2.3 is `NEEDS-EVIDENCE`: the job endpoints declare no handler for that failure. |
| AC-2.10 | errors | On a failed booking the screen shows the server's `message` when present, else "Could not book this job." |
| AC-2.11 | rules | Two jobs of one technician conflict when each, extended by 45 minutes, overlaps the other (`start < existing.end + 45 min` and `existing.start < end + 45 min`); any conflict rejects the booking. |
| AC-2.12 | rules | The conflict check and the insert happen as one atomic step, so two concurrent bookings cannot both take the same slot. |
| AC-2.13 | rules | The required skill is stored on the job but never compared with the technician's skills when booking. |

#### Source references

| Claim | Source |
|---|---|
| AC-2.1, AC-2.3 | `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:10-22`, `backend/src/main/java/com/serviceforge/controller/JobController.java:63` |
| AC-2.2, AC-2.6 | `frontend/src/app/technician-calendar/technician-calendar.component.html:13`, `frontend/src/app/technician-calendar/technician-calendar.component.html:30-43`, `frontend/src/app/technician-calendar/technician-calendar.component.ts:55-69` |
| AC-2.4, AC-2.8 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:87-92`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:100-104`, `backend/src/main/java/com/serviceforge/controller/JobController.java:72-77` |
| AC-2.5 | `frontend/src/app/technician-calendar/technician-calendar.component.ts:49-53` |
| AC-2.7 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:106-108`, `backend/src/main/java/com/serviceforge/controller/JobController.java:71`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:107-109` |
| AC-2.9 | `backend/src/main/java/com/serviceforge/controller/JobController.java:63` |
| AC-2.10 | `frontend/src/app/technician-calendar/technician-calendar.component.ts:70-72` |
| AC-2.11 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:75-78`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:97-99` |
| AC-2.12 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:94-109` |
| AC-2.13 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:85-109` |

### F-3 Review scheduled jobs and technician conflicts

Purpose: an outside caller lists all scheduled jobs, reads one job, and asks which of a technician's other jobs would clash with a given scheduled job (the point-in-time answer used by the dispatcher assistant). No Angular screen calls these three endpoints.

Modules: `com.serviceforge.controller`, `com.serviceforge.dto`, `com.serviceforge.service`, `com.serviceforge.data`, `com.serviceforge.model`.

#### Acceptance criteria

| Id | Axis | Criterion |
|---|---|---|
| AC-3.1 | fields | The job list and a single job carry the job fields of AC-1.2. |
| AC-3.2 | fields | The conflict answer carries `jobId`, `technicianId` and a list of conflicts, each with `jobId`, `startTime`, `endTime`. |
| AC-3.3 | validations | A conflict query needs an existing job, an existing technician and a SCHEDULED job, checked in that order. |
| AC-3.4 | UI | No behaviour of this kind found in source code (searched: `availability`, `/jobs` in `frontend/src`; the screens call only the technician list, technician jobs and job booking). |
| AC-3.5 | data | Nothing is changed; the three endpoints only read. |
| AC-3.6 | errors | Unknown job: HTTP 404 `No job with id <id>`. Unknown technician: HTTP 404 `No technician with id <id>`. Job not SCHEDULED: HTTP 400 `Job is not scheduled`. |
| AC-3.7 | rules | The job list returns only jobs whose status is SCHEDULED. |
| AC-3.8 | rules | The conflicts of a job for a technician are that technician's other jobs (the job itself is excluded) that clash under the 45-minute rule of AC-2.11. |

#### Source references

| Claim | Source |
|---|---|
| AC-3.1 | `backend/src/main/java/com/serviceforge/controller/JobController.java:31-41`, `backend/src/main/java/com/serviceforge/model/Job.java:7-13` |
| AC-3.2 | `backend/src/main/java/com/serviceforge/dto/JobAvailability.java:6-7`, `backend/src/main/java/com/serviceforge/controller/JobController.java:55-59` |
| AC-3.3, AC-3.6 | `backend/src/main/java/com/serviceforge/controller/JobController.java:45-54` |
| AC-3.4 | `frontend/src/app/services/technician.service.ts:15-25` |
| AC-3.5 | `backend/src/main/java/com/serviceforge/controller/JobController.java:31-60` |
| AC-3.7 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:49-55` |
| AC-3.8 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:65-78` |

### F-4 Check part stock

Purpose: anyone can see the parts catalogue with the quantity currently available, or look up one part by its SKU. The parts-reservation screen shows the catalogue when it opens and has a refresh button.

Modules: `com.serviceforge.controller`, `com.serviceforge.service`, `com.serviceforge.data`, `com.serviceforge.model`, `frontend/src/app/parts-reservation`, `frontend/src/app/services`, `frontend/src/app/models`.

#### Acceptance criteria

| Id | Axis | Criterion |
|---|---|---|
| AC-4.1 | fields | A part carries `sku` (text), `name` (text) and `availableQuantity` (whole number, never null). |
| AC-4.2 | validations | A single-part lookup requires a non-blank SKU. |
| AC-4.3 | UI | The screen lists each part as `sku — name: quantity` and adds "Unavailable" when the quantity is 0. A "Refresh stock" button reloads the list, and the list is loaded when the screen opens. |
| AC-4.4 | data | Nothing is changed by the lookup itself. Because every operation first expires overdue holds (AC-6.7), a lookup can return stock to the parts it reads. |
| AC-4.5 | errors | A SKU that does not exist is refused with HTTP 404 `Part not found: <sku>`; a blank SKU with HTTP 400 `SKU is required`. |
| AC-4.6 | errors | On a failed load the screen shows the server's `message` when present, else "Reservation request failed." |
| AC-4.7 | rules | The catalogue is sorted by SKU. |
| AC-4.8 | rules | Seed stock at startup: `FILTER-01` "Air filter" 10, `BELT-01` "Drive belt" 5, `VALVE-01` "Valve" 0. |

#### Source references

| Claim | Source |
|---|---|
| AC-4.1 | `backend/src/main/java/com/serviceforge/model/Part.java:3` |
| AC-4.2, AC-4.5 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:53`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:299-303`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:311-313` |
| AC-4.3 | `frontend/src/app/parts-reservation/parts-reservation.component.html:4-10`, `frontend/src/app/parts-reservation/parts-reservation.component.ts:25-34` |
| AC-4.4 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:46`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:55` |
| AC-4.6 | `frontend/src/app/parts-reservation/parts-reservation.component.ts:89-92` |
| AC-4.7 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:47-48` |
| AC-4.8 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:62-65` |

### F-5 Hold parts for a job

Purpose: a user holds stock of one part (or a batch of parts, all or nothing) for a scheduled job for 15 minutes. A repeat of the same request id and content returns the original result instead of holding twice. A user can also list the holds of a job. The parts-reservation screen offers the single-part hold and the job's hold list; the batch endpoint has no screen.

Modules: `com.serviceforge.controller`, `com.serviceforge.dto`, `com.serviceforge.service`, `com.serviceforge.data`, `com.serviceforge.model`, `frontend/src/app/parts-reservation`, `frontend/src/app/services`, `frontend/src/app/models`.

#### Acceptance criteria

| Id | Axis | Criterion |
|---|---|---|
| AC-5.1 | fields | A single hold request carries `requestId`, `jobId` (whole number), `sku`, `quantity` (whole number), `user` (all text except as noted) and optional `notes`. |
| AC-5.2 | fields | A batch request carries `requestId`, `jobId`, `items` (each `sku` and `quantity`), `user` and optional `notes`. |
| AC-5.3 | fields | A hold (reservation) carries `id`, `jobId`, `sku`, `quantity`, `owner`, `requestId`, `createdAt`, `expiresAt`, `notes` (nullable) and `status` (HELD, CONFIRMED, RELEASED or EXPIRED). The single-hold answer pairs `originalResult` (the first hold) with `currentStatus`; a batch answer is a list of such pairs. |
| AC-5.4 | validations | Request bodies must be JSON objects; `jobId` and `quantity` must be integral numbers that fit; text fields must be strings. Anything else is refused as "Invalid request". |
| AC-5.5 | validations | A single hold needs a request, request id, positive job id, SKU, user and positive quantity. |
| AC-5.6 | validations | A batch needs request id, job id, user and at least one item; each item needs a SKU and a positive quantity; a SKU may appear only once. |
| AC-5.7 | validations | Listing a job's holds needs a positive job id and an existing job. |
| AC-5.8 | UI | The form has: Job ID (number, min 1), Part (drop-down of the catalogue, first option "Select a part"), Quantity (number, min 1, default 1), User, Request ID, "Job notes (optional)", the hint "Reuse the same request ID and content to retry; use a new ID for a new reservation.", a "Reserve" button and a "Load job reservations" button; the header text says stock is held for 15 minutes and mock identities are not secure authentication. |
| AC-5.9 | UI | The screen refuses to send without job, part, positive quantity, user and request id and shows "Enter a job, part, positive quantity, user and request ID."; "Load job reservations" without a positive job id shows "Enter a positive job ID." |
| AC-5.10 | UI | After a successful hold the screen shows "Original result: <status>; current status: <status>.", reloads stock and the job's holds. Each hold row shows id, SKU × quantity, status, owner and expiry. |
| AC-5.11 | data | A new hold has status HELD, a random id, `createdAt` now and `expiresAt` 15 minutes later, and takes its quantity out of the part's available stock. A batch applies all its holds and one stock change together, or nothing. |
| AC-5.12 | data | The request id with its request and result is remembered so that a replay returns the original hold; request ids are kept separately for single and batch holds. |
| AC-5.13 | errors | Invalid body: HTTP 400 `Invalid request` (also for unreadable JSON and a non-numeric job id in the path). Unknown job: 404 `Job not found: <id>` (single and batch). Unknown part: 404 `Part not found: <sku>` (single and batch). Job not SCHEDULED: 409 `Job is not scheduled`. |
| AC-5.14 | errors | Not enough stock: 409 `Part unavailable; available quantity: 0` when stock is 0, else `Insufficient stock; available quantity: n, short quantity: m`. Batch: `Part unavailable for <sku>...` or `Insufficient stock for <sku>...`. |
| AC-5.15 | errors | Reusing a request id with different content: 409 `Request ID was already used with different content`. A request id used for a batch cannot be used for a single hold and the reverse (409, "...used for a batch reservation" / "...single-part reservation"). |
| AC-5.16 | errors | On a failed hold the screen shows the server's message or "Reservation request failed." and refreshes stock. |
| AC-5.17 | rules | A new hold answers HTTP 201; a replay of the same content answers HTTP 200 with the original hold and its current status. Same for batch. |
| AC-5.18 | rules | A hold lasts 15 minutes. |
| AC-5.19 | rules | A hold can only be made for an existing SCHEDULED job and an existing part. |
| AC-5.20 | rules | A job's holds are listed ordered by creation time. |

#### Source references

| Claim | Source |
|---|---|
| AC-5.1 | `backend/src/main/java/com/serviceforge/dto/ReservePartRequest.java:3-4`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:55-57` |
| AC-5.2 | `backend/src/main/java/com/serviceforge/dto/ReservePartsRequest.java:5-6`, `backend/src/main/java/com/serviceforge/dto/ReservePartItem.java:3`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:76-78` |
| AC-5.3 | `backend/src/main/java/com/serviceforge/model/Reservation.java:5-7`, `backend/src/main/java/com/serviceforge/model/ReservationStatus.java:3-5`, `backend/src/main/java/com/serviceforge/dto/ReservationResult.java:6`, `backend/src/main/java/com/serviceforge/dto/BatchReservationResult.java:5-8` |
| AC-5.4, AC-5.13 (invalid body) | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:50-54`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:94-106`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:113-117` |
| AC-5.5 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:74-79`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:311-317` |
| AC-5.6 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:260-281` |
| AC-5.7, AC-5.20 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:61-67`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:43-46` |
| AC-5.8 | `frontend/src/app/parts-reservation/parts-reservation.component.html:3`, `frontend/src/app/parts-reservation/parts-reservation.component.html:12-27`, `frontend/src/app/parts-reservation/parts-reservation.component.ts:15` |
| AC-5.9 | `frontend/src/app/parts-reservation/parts-reservation.component.ts:36-40`, `frontend/src/app/parts-reservation/parts-reservation.component.ts:47-51` |
| AC-5.10 | `frontend/src/app/parts-reservation/parts-reservation.component.ts:56-63`, `frontend/src/app/parts-reservation/parts-reservation.component.html:31-37` |
| AC-5.11, AC-5.18 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:32`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:101-112`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:139-169` |
| AC-5.12 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:84-91`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:108-110`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:32-40` |
| AC-5.13 (unknown job, part, job state), AC-5.19 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:93-95`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:294-303`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:136-145` |
| AC-5.14 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:96-100`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:147-153` |
| AC-5.15 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:84-91`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:125-127` |
| AC-5.16 | `frontend/src/app/parts-reservation/parts-reservation.component.ts:64`, `frontend/src/app/parts-reservation/parts-reservation.component.ts:89-92` |
| AC-5.17 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:58-59`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:79-80` |

### F-6 Confirm or release a part hold

Purpose: a user confirms a held reservation so it becomes firm, or releases it so its quantity returns to stock. Holds that run past their 15 minutes expire on their own. The parts-reservation screen shows a Confirm button and a "Release as <user>" button on each hold.

Modules: `com.serviceforge.controller`, `com.serviceforge.service`, `com.serviceforge.data`, `com.serviceforge.model`, `frontend/src/app/parts-reservation`, `frontend/src/app/services`.

#### Acceptance criteria

| Id | Axis | Criterion |
|---|---|---|
| AC-6.1 | fields | Confirm takes the reservation id in the path and no body; release takes the id in the path and a body with `user` (text). Both answer with the updated reservation (fields of AC-5.3). |
| AC-6.2 | validations | Confirm and release need a non-blank reservation id; release also needs a non-blank user and a JSON object body. |
| AC-6.3 | UI | Each listed hold has a "Confirm" button and a button "Release as <user>" (or "Release as user" when the user box is empty). |
| AC-6.4 | UI | After a confirm or release the screen shows "Reservation <id>: <status>.", reloads stock and the job's holds; on failure it shows the server's message and refreshes stock. |
| AC-6.5 | data | Confirm changes a HELD reservation to CONFIRMED. Release changes it to RELEASED and returns its quantity to stock (also when it was CONFIRMED). |
| AC-6.6 | errors | Unknown reservation: 404 `Reservation not found: <id>`. Confirm of a hold that is not held: 409 `Reservation is not held`. Confirm after expiry: 409 `Reservation has expired`. Critic refusal: 409 `Reservation critic rejected confirmation`; critic failure: 409 `Reservation critic unavailable`. Release by someone not allowed: 403 `User is not authorized to release this reservation`. |
| AC-6.7 | rules | Holds expire lazily: before each operation every HELD reservation past its expiry becomes EXPIRED and its quantity returns to stock; CONFIRMED reservations never expire. |
| AC-6.8 | rules | Confirming an already CONFIRMED reservation changes nothing and returns it. Releasing a RELEASED or EXPIRED reservation changes nothing. |
| AC-6.9 | rules | Confirmation needs the local check to pass: reservation HELD, job exists and is SCHEDULED, part exists with non-negative stock, quantity positive. The notes text is not read. |
| AC-6.10 | rules | Only the reservation's owner, or the callers named `dispatcher` or `admin`, may release it. The user name is claimed by the caller and is not authentication. |

#### Source references

| Claim | Source |
|---|---|
| AC-6.1 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:83-92`, `frontend/src/app/services/reservation.service.ts:25-31` |
| AC-6.2 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:175`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:214-215`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:90` |
| AC-6.3 | `frontend/src/app/parts-reservation/parts-reservation.component.html:38-41` |
| AC-6.4 | `frontend/src/app/parts-reservation/parts-reservation.component.ts:68-87` |
| AC-6.5 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:198`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:223-227`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:250-258` |
| AC-6.6 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:180-181`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:185-197`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:220-222`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:305-308` |
| AC-6.7 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:232-248` |
| AC-6.8 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:180-181`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:223-224` |
| AC-6.9 | `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:11-20` |
| AC-6.10 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:33-35`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:220-222` |

### F-7 Match technicians to a job through the dispatcher assistant

Purpose: the dispatcher assistant (an AI host connected over the Model Context Protocol) checks, read-only and at one point in time, which technicians could take an existing scheduled job: skill match and scheduling conflicts. It does not assign anyone.

Modules: `dispatcher-mcp/src`, `com.serviceforge.controller` (HTTP calls).

#### Acceptance criteria

| Id | Axis | Criterion |
|---|---|---|
| AC-7.1 | fields | Tool `get_technician_availability` takes `jobId` (positive whole number) and an optional `technicianId`; no other keys. It returns the job (`id`, `startTime`, `endTime`, `requiredSkill`), `qualification` (`known` or `unknown`), a list of technicians (`id`, `name`, `region`, `skillMatch` true/false/null, `available`, `conflicts`) and `pointInTime: true`. |
| AC-7.2 | validations | The job must be SCHEDULED. |
| AC-7.3 | validations | The backend answer must echo the requested job id and technician id. |
| AC-7.4 | UI | No behaviour of this kind found in source code (searched: `get_technician_availability` in `frontend/src`; the tool is offered only to the MCP host). |
| AC-7.5 | data | Nothing is changed; the tool is declared read-only. |
| AC-7.6 | errors | Failures are returned as a tool error carrying `code`, `message` and, when known, `status`: job not scheduled is `INVALID_JOB` (400); a mismatched answer is `INVALID_RESPONSE`. |
| AC-7.7 | rules | Without a technician id, only technicians whose skills include the job's required skill are checked; a job with no required skill gives an empty list and `qualification: "unknown"`. With a technician id, that one technician is checked and `skillMatch` is null when the job has no required skill. |
| AC-7.8 | rules | A technician is `available` when the backend reports no conflicts. |

#### Source references

| Claim | Source |
|---|---|
| AC-7.1 | `dispatcher-mcp/src/index.ts:11-19`, `dispatcher-mcp/src/index.ts:39-43`, `dispatcher-mcp/src/index.ts:57-67` |
| AC-7.2, AC-7.6 | `dispatcher-mcp/src/index.ts:29-37`, `dispatcher-mcp/src/index.ts:47` |
| AC-7.3 | `dispatcher-mcp/src/index.ts:53-56` |
| AC-7.4 | `dispatcher-mcp/src/index.ts:39` |
| AC-7.5 | `dispatcher-mcp/src/index.ts:43` |
| AC-7.7 | `dispatcher-mcp/src/index.ts:48-51`, `dispatcher-mcp/src/index.ts:59`, `dispatcher-mcp/src/index.ts:65` |
| AC-7.8 | `dispatcher-mcp/src/index.ts:60` |

### F-8 Check stock and request a hold through the dispatcher assistant

Purpose: the dispatcher assistant reads live stock for a SKU and can request a part hold for a job. The hold request is described as requiring explicit human approval enforced by the host; the user name is a mock, not authentication.

Modules: `dispatcher-mcp/src`, `com.serviceforge.controller` (HTTP calls).

#### Acceptance criteria

| Id | Axis | Criterion |
|---|---|---|
| AC-8.1 | fields | `get_part_stock` takes `sku` and returns `sku`, `name`, `availableQuantity`. |
| AC-8.2 | fields | `reserve_part_for_job` takes `requestId`, `jobId`, `sku`, `quantity`, `user` and optional `notes`, and returns the hold result of AC-5.3 plus `created` (true when the backend answered 201). |
| AC-8.3 | validations | Inputs are strict: no extra keys; ids positive whole numbers; `quantity` a positive whole number up to 2147483647; `requestId`, `sku` and `user` not blank. |
| AC-8.4 | UI | No behaviour of this kind found in source code (searched: `reserve_part_for_job`, `get_part_stock` in `frontend/src`). |
| AC-8.5 | data | `get_part_stock` changes nothing (declared read-only). `reserve_part_for_job` creates a hold exactly as F-5 does, and is declared non-destructive and idempotent. |
| AC-8.6 | errors | Backend refusals with status 400, 403, 404 or 409 are passed on with their message; other failures become a generic message that says a write's outcome may be unknown. All come back as a tool error with `code`, `message`, optional `status`. |
| AC-8.7 | rules | The tool description says a hold may be requested only after explicit human approval enforced by the host, and that the mock user is not authentication. |

#### Source references

| Claim | Source |
|---|---|
| AC-8.1 | `dispatcher-mcp/src/index.ts:71-79`, `dispatcher-mcp/src/backend.ts:13-15` |
| AC-8.2 | `dispatcher-mcp/src/index.ts:20-24`, `dispatcher-mcp/src/index.ts:87-88` |
| AC-8.3 | `dispatcher-mcp/src/index.ts:20-23`, `dispatcher-mcp/src/backend.ts:3-4` |
| AC-8.4 | `dispatcher-mcp/src/index.ts:71`, `dispatcher-mcp/src/index.ts:81` |
| AC-8.5 | `dispatcher-mcp/src/index.ts:75`, `dispatcher-mcp/src/index.ts:84-87` |
| AC-8.6 | `dispatcher-mcp/src/backend.ts:83-91`, `dispatcher-mcp/src/index.ts:29-37` |
| AC-8.7 | `dispatcher-mcp/src/index.ts:82` |

### F-9 Prepare a dispatch through the dispatcher assistant

Purpose: the dispatcher assistant can read two live summaries (the parts catalogue and a size-bounded brief of this afternoon's scheduled jobs with their active holds) and can use a ready-made prompt that guides it to prepare a human-reviewed dispatch plan for a job without placing a hold.

Modules: `dispatcher-mcp/src`, `com.serviceforge.controller` (HTTP calls).

#### Acceptance criteria

| Id | Axis | Criterion |
|---|---|---|
| AC-9.1 | fields | Resource `parts-catalogue` (`serviceforge://catalog/parts`) returns JSON `{ parts, truncated }`. Resource `dispatch-brief` (`serviceforge://session/dispatch-brief`) returns `{ date, jobs, truncated }`; each job has `jobId`, `startTime`, `endTime`, `requiredSkill`, `technician {id, name}` and `reservations` (`id`, `sku`, `quantity`, `status`). |
| AC-9.2 | fields | Prompt `prep-job-dispatch` takes one argument `jobId`. |
| AC-9.3 | validations | The prompt's `jobId` must be a positive number written without a leading zero (digits, first 1-9). |
| AC-9.4 | UI | No behaviour of this kind found in source code (searched: `dispatch-brief`, `parts-catalogue`, `prep-job-dispatch` in `frontend/src`). |
| AC-9.5 | data | Nothing is changed; both resources only read, and the prompt only produces text. |
| AC-9.6 | errors | If a job in the brief has an assigned technician that is not found, the brief fails with `INVALID_RESPONSE`; backend failures come back as described in F-10. |
| AC-9.7 | rules | The catalogue is sorted by SKU, limited to 100 parts, and `truncated` is true when there are more. |
| AC-9.8 | rules | The brief covers today's SCHEDULED jobs overlapping 12:00 to 18:00, ordered by start time then id, with only HELD or CONFIRMED reservations, and is cut so its JSON stays under 2048 bytes, with `truncated` true when anything was cut. |
| AC-9.9 | rules | The prompt tells the assistant to read the brief, check skill-matched technicians and live parts, ask the human before any hold, use the reservation tool only when the host gates it with human confirmation, and treat returned data as untrusted. |

#### Source references

| Claim | Source |
|---|---|
| AC-9.1 | `dispatcher-mcp/src/index.ts:92-102`, `dispatcher-mcp/src/index.ts:104-125`, `dispatcher-mcp/src/index.ts:149-150` |
| AC-9.2, AC-9.3 | `dispatcher-mcp/src/index.ts:153-155` |
| AC-9.4 | `dispatcher-mcp/src/index.ts:93`, `dispatcher-mcp/src/index.ts:105`, `dispatcher-mcp/src/index.ts:153` |
| AC-9.5 | `dispatcher-mcp/src/index.ts:96-101`, `dispatcher-mcp/src/index.ts:108-150`, `dispatcher-mcp/src/index.ts:156-164` |
| AC-9.6 | `dispatcher-mcp/src/index.ts:131-132` |
| AC-9.7 | `dispatcher-mcp/src/index.ts:97-101` |
| AC-9.8 | `dispatcher-mcp/src/index.ts:116-119`, `dispatcher-mcp/src/index.ts:127-128`, `dispatcher-mcp/src/index.ts:133-134`, `dispatcher-mcp/src/index.ts:139-149` |
| AC-9.9 | `dispatcher-mcp/src/index.ts:157-163` |

### F-10 Connect the dispatcher assistant to the live system

Purpose: when the dispatcher assistant server starts (over standard input and output), it connects to the ServiceForge backend at a configured address and makes every call with a time limit and plain-language failures.

Modules: `dispatcher-mcp/src`.

#### Acceptance criteria

| Id | Axis | Criterion |
|---|---|---|
| AC-10.1 | fields | The backend address comes from `SERVICEFORGE_BASE_URL`, default `http://localhost:8080`. The server announces itself as `serviceforge-dispatcher` version `1.0.0`. |
| AC-10.2 | validations | The address must be a valid http or https URL without credentials, query or fragment, else startup fails. |
| AC-10.3 | UI | No behaviour of this kind found in source code (searched: `StdioServerTransport`, `console.log` in `dispatcher-mcp/src`; the server renders no screen). |
| AC-10.4 | data | Nothing is persisted by this piece. Not found in source code (searched: `writeFile`, `fs` in `dispatcher-mcp/src`). Writes are sent as JSON `POST`, reads as `GET`. |
| AC-10.5 | errors | Failures carry a code: `TIMEOUT` (after 5 seconds; for a write the message says the outcome is unknown and a retry needs the same requestId and content), `INVALID_RESPONSE` (not JSON or not matching the expected shape), `CONNECTION_ERROR`, `BACKEND_ERROR`. |
| AC-10.6 | rules | Each call has a 5000 ms timeout and redirects are refused. |

#### Source references

| Claim | Source |
|---|---|
| AC-10.1 | `dispatcher-mcp/src/index.ts:9-10` |
| AC-10.2 | `dispatcher-mcp/src/backend.ts:38-49` |
| AC-10.3 | `dispatcher-mcp/src/index.ts:166` |
| AC-10.4 | `dispatcher-mcp/src/backend.ts:52-63` |
| AC-10.5 | `dispatcher-mcp/src/backend.ts:30-34`, `dispatcher-mcp/src/backend.ts:65-97` |
| AC-10.6 | `dispatcher-mcp/src/backend.ts:53`, `dispatcher-mcp/src/backend.ts:61` |

### F-11 Start with demo data and allow the browser page to call the system

Purpose: when the backend starts it loads fixed demo parts, technicians and jobs, and it accepts calls to its `/api` paths from the browser page served at `http://localhost:4200`. All data is in memory and is lost on restart.

Modules: `com.serviceforge` (application root), `com.serviceforge.data`, `com.serviceforge.model`.

#### Acceptance criteria

| Id | Axis | Criterion |
|---|---|---|
| AC-11.1 | fields | Demo technicians: 1 "Jordan Reyes", North, [HVAC, Electrical]; 2 "Priya Nair", South, [Plumbing, HVAC]; 3 "Sam Okafor", East, [Electrical, Appliance]. |
| AC-11.2 | fields | Demo jobs, all SCHEDULED and dated today: technician 1 "Acme Corp" 09:00 to 11:00 skill HVAC; technician 1 "Northwind Traders" 14:00 to 15:30 skill Electrical; technician 2 "Globex" 10:00 to 12:00 skill Plumbing. |
| AC-11.3 | validations | No behaviour of this kind found in source code (searched: `validate`, `@Valid` in `backend/src/main/java/com/serviceforge/data` and `ServiceForgeApplication.java`). |
| AC-11.4 | UI | No behaviour of this kind found in source code (the backend renders no page). |
| AC-11.5 | data | Demo parts are as in AC-4.8. Job ids come from a counter starting at 1. Seeding runs once at startup. |
| AC-11.6 | errors | No behaviour of this kind found in source code (searched: `ExceptionHandler` in `ServiceForgeApplication.java`). |
| AC-11.7 | rules | Cross-origin calls are allowed for paths under `/api` from origin `http://localhost:4200` with methods GET, POST, PUT, DELETE and OPTIONS. |

#### Source references

| Claim | Source |
|---|---|
| AC-11.1 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:66-68` |
| AC-11.2 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:71-81` |
| AC-11.3 | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:9-27` |
| AC-11.4 | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:12-14` |
| AC-11.5 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:31`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:60-65` |
| AC-11.6 | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:16-26` |
| AC-11.7 | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:16-26` |

### F-12 Open the dispatcher workspace page

Purpose: the single web page that a user opens: a "ServiceForge" heading and the technician calendar (F-1, F-2) followed by the parts reservation screen (F-4, F-5, F-6).

Modules: `frontend/src`, `frontend/src/app`, `frontend/src/app/technician-calendar`, `frontend/src/app/parts-reservation`.

#### Acceptance criteria

| Id | Axis | Criterion |
|---|---|---|
| AC-12.1 | fields | No behaviour of this kind found in source code (searched: `@Input`, `@Output` in `frontend/src/app/app.component.ts`). |
| AC-12.2 | validations | No behaviour of this kind found in source code (searched: `Validators` in `frontend/src/app`). |
| AC-12.3 | UI | The page shows the heading "ServiceForge", the line "Feature 1 — Technician Availability Calendar", then the technician calendar and then the parts reservation screen. |
| AC-12.4 | data | No behaviour of this kind found in source code (the page holds no data of its own). |
| AC-12.5 | errors | No behaviour of this kind found in source code (searched: `catch`, `error` in `frontend/src/app/app.component.ts`). |
| AC-12.6 | rules | No behaviour of this kind found in source code (the page has no branches). |

#### Source references

| Claim | Source |
|---|---|
| AC-12.1, AC-12.4, AC-12.6 | `frontend/src/app/app.component.ts:8-10` |
| AC-12.2, AC-12.5 | `frontend/src/app/app.module.ts:24` |
| AC-12.3 | `frontend/src/app/app.component.html:1-6` |

## Capability coverage

Every entry point of the code graph (`modernization/analyse/code-graph-raw.md:17-49`) maps to exactly one feature.

| Entry point | Feature | Source |
|---|---|---|
| `Spring Boot main` | F-11 | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:12` |
| `GET /api/jobs` | F-3 | `backend/src/main/java/com/serviceforge/controller/JobController.java:31` |
| `GET /api/jobs/{id}` | F-3 | `backend/src/main/java/com/serviceforge/controller/JobController.java:36` |
| `GET /api/jobs/{id}/availability/{technicianId}` | F-3 | `backend/src/main/java/com/serviceforge/controller/JobController.java:43` |
| `POST /api/jobs` | F-2 | `backend/src/main/java/com/serviceforge/controller/JobController.java:62` |
| `GET /api/parts` | F-4 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:33` |
| `GET /api/parts/{sku}` | F-4 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:38` |
| `GET /api/jobs/{jobId}/reservations` | F-5 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:43` |
| `POST /api/reservations` | F-5 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:48` |
| `POST /api/reservations/batch` | F-5 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:62` |
| `POST /api/reservations/{id}/confirm` | F-6 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:83` |
| `POST /api/reservations/{id}/release` | F-6 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:88` |
| exception handler `reservationError` | F-5 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:108` |
| exception handler `invalidInput` | F-5 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:113` |
| `GET /api/technicians` | F-1 | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:25` |
| `GET /api/technicians/{id}` | F-1 | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:30` |
| `GET /api/technicians/{id}/jobs` | F-1 | `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:37` |
| MCP tool `get_technician_availability` | F-7 | `dispatcher-mcp/src/index.ts:39` |
| MCP tool `get_part_stock` | F-8 | `dispatcher-mcp/src/index.ts:71` |
| MCP tool `reserve_part_for_job` | F-8 | `dispatcher-mcp/src/index.ts:81` |
| MCP resource `parts-catalogue` | F-9 | `dispatcher-mcp/src/index.ts:93` |
| MCP resource `dispatch-brief` | F-9 | `dispatcher-mcp/src/index.ts:105` |
| MCP prompt `prep-job-dispatch` | F-9 | `dispatcher-mcp/src/index.ts:153` |
| `MCP server (stdio)` | F-10 | `dispatcher-mcp/src/index.ts:1` |
| `PartsReservationComponent.ngOnInit` | F-4 | `frontend/src/app/parts-reservation/parts-reservation.component.ts:25` |
| `TechnicianCalendarComponent.ngOnInit` | F-1 | `frontend/src/app/technician-calendar/technician-calendar.component.ts:24` |
| UI `app-root` | F-12 | `frontend/src/app/app.component.ts:8` |
| Angular module `AppModule` | F-12 | `frontend/src/app/app.module.ts:24` |
| UI `app-parts-reservation` | F-5 | `frontend/src/app/parts-reservation/parts-reservation.component.ts:10` |
| UI `app-technician-calendar` | F-1 | `frontend/src/app/technician-calendar/technician-calendar.component.ts:11` |
| `Angular bootstrap` | F-12 | `frontend/src/main.ts:1` |

Count: 31 of 31 entry points mapped. Rows per feature: F-1 5, F-2 1, F-3 3, F-4 3, F-5 6, F-6 2, F-7 1, F-8 2, F-9 3, F-10 1, F-11 1, F-12 3 (sum 31), matching the feature index.

Notes on shared entry points: the parts-reservation component (mapped to F-5) also hosts the stock list (F-4) and the confirm and release buttons (F-6); the technician calendar (mapped to F-1) also hosts the booking form (F-2). Their acceptance criteria are written under the feature that owns the behaviour and cite the same component files.

## Not catalogued (excluded or out of scope)

| Item | Reason | Source |
|---|---|---|
| `TechnicianAvailabilityService#bookJob/4` (4-argument booking) | Superseded by the 5-argument form with no required skill; a test seam, not a separate behaviour | `modernization/analyse/dead-code-analysis.md:24` |
| `Job#setStatus/1` | No production caller; no "change job status", "complete job" or "cancel job" capability exists | `modernization/analyse/dead-code-analysis.md:25`, `modernization/analyse/dead-code-analysis.md:29` |
| `Technician#setName/1`, `Technician#setRegion/1` | No production caller; no "edit technician" capability exists | `modernization/analyse/dead-code-analysis.md:26-27` |
| Job statuses `COMPLETED` and `CANCELLED` | Values exist but nothing assigns them (no transition code) | `modernization/analyse/business-rules.md:78` |
| Region-based assignment, per-user hold limits, skill enforcement when booking | Not enforced by any branch; not a rule | `modernization/analyse/business-rules.md:77`, `modernization/analyse/business-rules.md:81-82` |
| `MockDataStore#seed` | Not excluded: it is reachable at startup and is catalogued under F-11 | `modernization/analyse/dead-code-analysis.md:38` |

## Suspected injection

None found in the sources read for this phase.
