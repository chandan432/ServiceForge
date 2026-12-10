# Gap scenarios

Status: draft, not part of the lock until a human approves them. Each scenario describes current legacy behaviour (so it can be run against the legacy to prove it passes before it joins any baseline). Anchors: AC ids from `modernization/specify/functional-requirements.md`, production lines cited in backticks. A scenario that I cannot ground in a cited line is `NEEDS-EVIDENCE`. Count: 26 behavioural scenarios + 13 absence scenarios = 39, one per uncovered AC (see `test-audit.md`).

## Scenarios

### Behavioural gaps (26)

#### F-1 View technicians and their schedules

**AC-1.4** Technicians card.
- Given the technician list contains "Jordan Reyes" in North and the screen has loaded it
- When the screen is rendered
- Then a "Technicians" card shows one button per technician labelled `name (region)`, and the selected technician's button is bold.
- Code: `frontend/src/app/technician-calendar/technician-calendar.component.html:1-11`

**AC-1.5** Open selects first; select clears error.
- Given the backend returns technicians and a prior error message is showing
- When the screen opens, and later the user selects another technician
- Then the first technician is selected on open; selecting clears the error message and loads that technician's jobs.
- Code: `frontend/src/app/technician-calendar/technician-calendar.component.ts:24-37`

**AC-1.6** Jobs table and empty text.
- Given a selected technician with jobs, and another with none
- When the jobs are shown
- Then a table with columns Customer, Start, End, Status lists the jobs sorted by start time; with none, "No jobs scheduled yet." is shown instead of the table.
- Code: `frontend/src/app/technician-calendar/technician-calendar.component.html:13-28`, `frontend/src/app/technician-calendar/technician-calendar.component.ts:39-47`

**AC-1.7** No technician is created or edited.
- Given the technician controller exposes only reads
- When `POST` or `PUT` is sent to `/api/technicians`
- Then no technician is created or edited (the mapping does not exist; expected status code of the refusal is `NEEDS-EVIDENCE` because no handler is declared). The seed list is unchanged afterwards.
- Code: `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:25-37`

#### F-2 Book a job for a technician

**AC-2.2** Booking form has three inputs.
- Given a technician is selected
- When the "Book a new job" card renders
- Then there are inputs for customer name, start time and end time and no required-skill input, so the request carries no `requiredSkill`.
- Code: `frontend/src/app/technician-calendar/technician-calendar.component.html:30-43`, `frontend/src/app/technician-calendar/technician-calendar.component.ts:55-69`

**AC-2.5** Screen refuses an incomplete form.
- Given a technician is selected and the customer name is empty
- When the user presses "Book job"
- Then no request is sent and "Fill in customer name, start time, and end time." is shown (same when start or end is empty or no technician is selected).
- Code: `frontend/src/app/technician-calendar/technician-calendar.component.ts:49-53`

**AC-2.6** Success empties the form and reloads.
- Given a valid form and a backend that books the job
- When the user presses "Book job"
- Then the three inputs are emptied and the technician's jobs are reloaded.
- Code: `frontend/src/app/technician-calendar/technician-calendar.component.ts:55-69`, `frontend/src/app/technician-calendar/technician-calendar.component.html:13`

**AC-2.10** Failure message.
- Given the backend refuses the booking, once with a body `{message: "x"}` and once without a message
- When the user books
- Then the screen shows the server message `x`, or "Could not book this job." when none is present.
- Code: `frontend/src/app/technician-calendar/technician-calendar.component.ts:70-72`

#### F-3 Review scheduled jobs and technician conflicts

**AC-3.2** Conflict answer shape.
- Given seed job 1 (technician 1, 09:00-11:00) and technician 1's other seed job at 14:00-15:30 is outside the buffer
- When `GET /api/jobs/1/availability/1` is called
- Then the answer has `jobId` 1, `technicianId` 1 and a `conflicts` list whose entries have `jobId`, `startTime`, `endTime` (an empty list here). A second case with an overlapping booked job returns that job's three fields.
- Code: `backend/src/main/java/com/serviceforge/dto/JobAvailability.java:6-7`, `backend/src/main/java/com/serviceforge/controller/JobController.java:55-59`

**AC-3.3** Check order and errors (also the availability-route errors of AC-3.6).
- Given job ids 999 (unknown) and 1 (SCHEDULED), technician 999 (unknown), and a job with status other than SCHEDULED
- When `GET /api/jobs/999/availability/1`, `/api/jobs/1/availability/999` and the availability of the non-scheduled job are called
- Then the answers are, in that order of checking: 404 `No job with id 999`; 404 `No technician with id 999`; 400 `Job is not scheduled`.
- Code: `backend/src/main/java/com/serviceforge/controller/JobController.java:45-54`

**AC-3.5** Reads change nothing.
- Given the seed data
- When `GET /api/jobs`, `GET /api/jobs/1` and `GET /api/jobs/1/availability/1` are called repeatedly
- Then the jobs list and the contents of every job are identical before and after.
- Code: `backend/src/main/java/com/serviceforge/controller/JobController.java:31-60`

#### F-4 Check part stock

**AC-4.2** Blank SKU lookup (also the 400 half of AC-4.5).
- Given the reservation service on the seed
- When a stock lookup is made with a blank SKU (`" "`) at service level
- Then the refusal is HTTP 400 `SKU is required`. (The HTTP route with a blank path segment is `NEEDS-EVIDENCE`: routing of an empty path variable is not read.)
- Code: `backend/src/main/java/com/serviceforge/service/ReservationService.java:53`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:299-303`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:311-313`

**AC-4.6** Failed stock load message.
- Given the catalogue request fails, once with `{message: "m"}` and once without a message
- When the parts screen loads or refreshes
- Then the screen shows `m`, or "Reservation request failed." when no message is present.
- Code: `frontend/src/app/parts-reservation/parts-reservation.component.ts:89-92`

**AC-4.7** Catalogue sorted by SKU.
- Given the seed parts FILTER-01, BELT-01, VALVE-01
- When `GET /api/parts` is called
- Then the order is BELT-01, FILTER-01, VALVE-01.
- Code: `backend/src/main/java/com/serviceforge/service/ReservationService.java:47-48`

#### F-5 Hold parts for a job

**AC-5.7** Listing a job's holds.
- Given the seed with job 1 existing
- When the holds of job 0 (not positive) and of job 999 (unknown) are requested
- Then the first is refused as invalid (400) and the second as not found (404 `Job not found: 999`); job 1 with no holds returns an empty list.
- Code: `backend/src/main/java/com/serviceforge/service/ReservationService.java:61-67`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:43-46`

**AC-5.8** Hold form fields.
- Given the parts screen
- When it renders
- Then it shows Job ID (number, min 1), Part (drop-down, first option "Select a part"), Quantity (number, min 1, default 1), User, Request ID, "Job notes (optional)", the retry hint, "Reserve" and "Load job reservations" buttons, and the 15-minute and mock-identity header text.
- Code: `frontend/src/app/parts-reservation/parts-reservation.component.html:3`, `frontend/src/app/parts-reservation/parts-reservation.component.html:12-27`, `frontend/src/app/parts-reservation/parts-reservation.component.ts:15`

**AC-5.9** Client-side refusals.
- Given the form with a missing user (or a quantity of 0), and another with no job id
- When "Reserve" and then "Load job reservations" are pressed
- Then no request is sent and "Enter a job, part, positive quantity, user and request ID." and "Enter a positive job ID." are shown respectively.
- Code: `frontend/src/app/parts-reservation/parts-reservation.component.ts:36-40`, `frontend/src/app/parts-reservation/parts-reservation.component.ts:47-51`

**AC-5.20** Holds ordered by creation time.
- Given two holds on job 1 created one after the other
- When the job's holds are listed
- Then they are ordered by `createdAt`, earliest first.
- Code: `backend/src/main/java/com/serviceforge/service/ReservationService.java:61-67`

#### F-6 Confirm or release a part hold

**AC-6.2** Confirm and release input checks.
- Given the reservation service
- When confirm is called with a blank id, and release with a blank id or blank user
- Then each is refused as a client error (400) before any change; release also requires a JSON object body at the HTTP layer.
- Code: `backend/src/main/java/com/serviceforge/service/ReservationService.java:175`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:214-215`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:90`

#### F-7 to F-10 Dispatcher assistant

**AC-7.3** Echoed ids.
- Given a backend that answers an availability request with a different `jobId` or `technicianId`
- When `get_technician_availability` is called
- Then the tool returns an error with code `INVALID_RESPONSE`.
- Code: `dispatcher-mcp/src/index.ts:53-56`

**AC-8.7** Tool description wording.
- Given the MCP server is listed
- When the description of `reserve_part_for_job` is read
- Then it says a hold may be requested only after explicit human approval enforced by the host, and that the mock user is not authentication.
- Code: `dispatcher-mcp/src/index.ts:82`

**AC-9.3** Prompt jobId format.
- Given the prompt `prep-job-dispatch`
- When it is requested with `jobId` "01", "0", "abc" and "12"
- Then "01", "0" and "abc" are refused (a positive number without a leading zero is required) and "12" is accepted.
- Code: `dispatcher-mcp/src/index.ts:153-155`

**AC-9.6** Brief with unknown technician.
- Given a scheduled job in the brief window whose assigned technician is not in the technician list
- When the `dispatch-brief` resource is read
- Then it fails with `INVALID_RESPONSE`.
- Code: `dispatcher-mcp/src/index.ts:131-132`

**AC-10.2** Base URL validation.
- Given `SERVICEFORGE_BASE_URL` set to a non-http value, a URL with credentials, a query or a fragment
- When the server starts
- Then startup fails.
- Code: `dispatcher-mcp/src/backend.ts:38-49`

#### F-11 and F-12

**AC-11.7** CORS.
- Given the running backend
- When a request to a path under `/api` arrives from origin `http://localhost:4200` (including a preflight `OPTIONS`)
- Then it is allowed for GET, POST, PUT, DELETE, OPTIONS; the same from another origin is not allowed. (Exact response headers are `NEEDS-EVIDENCE`: only the registration lines were read.)
- Code: `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:16-26`

**AC-12.3** Page content.
- Given the app root component
- When it renders
- Then it shows the heading "ServiceForge", the line "Feature 1 — Technician Availability Calendar", then the technician calendar, then the parts reservation screen.
- Code: `frontend/src/app/app.component.html:1-6`

### Absence ACs (13)

These ACs state that no behaviour exists. The scenario proves the absence by the search named; it passes against the legacy while the code is unchanged.

| AC | Given / When / Then | Code |
|---|---|---|
| AC-3.4 | Given the Angular source, when `availability` and `/jobs` are searched, then the screens call only the technician list, technician jobs and job booking | `frontend/src/app/services/technician.service.ts:15-25` |
| AC-7.4 | Given the Angular source, when `get_technician_availability` is searched, then nothing is found | `dispatcher-mcp/src/index.ts:39` |
| AC-8.4 | Given the Angular source, when `reserve_part_for_job` and `get_part_stock` are searched, then nothing is found | `dispatcher-mcp/src/index.ts:71`, `dispatcher-mcp/src/index.ts:81` |
| AC-9.4 | Given the Angular source, when `dispatch-brief`, `parts-catalogue`, `prep-job-dispatch` are searched, then nothing is found | `dispatcher-mcp/src/index.ts:93`, `dispatcher-mcp/src/index.ts:105`, `dispatcher-mcp/src/index.ts:153` |
| AC-10.3 | Given the MCP server source, when `console.log` is searched, then it renders no screen (stdout is reserved for the protocol) | `dispatcher-mcp/src/index.ts:166` |
| AC-11.3 | Given the data and application root source, when `validate` and `@Valid` are searched, then nothing is found | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:9-27` |
| AC-11.4 | Given the backend start, when it is running, then it renders no page | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:12-14` |
| AC-11.6 | Given the application root, when `ExceptionHandler` is searched, then nothing is found | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:16-26` |
| AC-12.1 | Given `AppComponent`, when `@Input` and `@Output` are searched, then nothing is found | `frontend/src/app/app.component.ts:8-10` |
| AC-12.2 | Given the Angular source, when `Validators` is searched, then nothing is found | `frontend/src/app/app.module.ts:24` |
| AC-12.4 | Given `AppComponent`, when it is read, then it holds no data of its own | `frontend/src/app/app.component.ts:8-10` |
| AC-12.5 | Given `AppComponent`, when `catch` and `error` are searched, then nothing is found | `frontend/src/app/app.module.ts:24` |
| AC-12.6 | Given `AppComponent`, when it is read, then it has no branches | `frontend/src/app/app.component.ts:8-10` |

## Grounding

- Every behavioural scenario takes its expected result from the matching acceptance criterion in `modernization/specify/functional-requirements.md` and cites the lines of that criterion's source reference table; I did not re-derive new behaviour.
- `NEEDS-EVIDENCE` items: the status of a refused `POST`/`PUT` on technicians (AC-1.7); the routing of a blank SKU over HTTP (AC-4.2); the exact CORS response headers (AC-11.7). The numeric status of the empty-body 400 of AC-2.9 is already pinned by a baseline test and needs no scenario.
- Spec criteria written as "No behaviour of this kind found in source code" are not behaviour; their scenarios are the stated searches. They were not re-run by me (no shell); a human or the runner should run them as source searches.
- Partial remainders of covered ACs (AC-3.6 availability errors, AC-4.5 blank SKU) are folded into the AC-3.3 and AC-4.2 scenarios, so no AC has two scenarios.
- Suspected injection: none found in the sources read for this file.
