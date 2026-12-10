# Dead-code analysis

Status: draft. Input: `modernization/analyse/dead-code-candidates-raw.md`. Exclusion is never deletion: nothing in `backend/`, `frontend/` or `dispatcher-mcp/` is changed. Evidence tier: tier-1 graph (`modernization/analyse/code-graph-raw.md:5`).

## Reachability summary

Copied from `modernization/analyse/dead-code-candidates-raw.md:5`: **202 of 237 graph nodes are reachable** from **31 entry points** (kinds: main, HTTP, exception-handler, MCP tool, MCP resource, MCP prompt, framework lifecycle, UI component, Angular module). **29 unreached nodes**: 0 `CANDIDATE`, 2 `TEST-ONLY`, 27 `FALSE-POSITIVE`.

After verification by source reading:

| Result | Count | Notes |
|---|---|---|
| Reached | 202 | as in the raw file |
| Unreached, cleared as framework-invoked or serialised (false positives) | 27 raw rows (24 stay cleared, 3 carry a residual finding, see Exclusion list) | published below |
| Unreached, test-only | 2 raw rows | one is a real test-only overload, one is framework-invoked (see Test-only code) |
| Candidates needing exclusion after verification | 4 | `TechnicianAvailabilityService#bookJob/4` and three setters |

## Exclusion list

The raw tool found no `CANDIDATE`. Reading the source and the call sites changes the picture for four members. Each has a reason, evidence and the four false-positive checks (D = dynamic dispatch, C = config or framework-invoked, T = test-only, X = called from outside). Searches used: `bookJob(`, `setStatus|setName|setRegion` in `backend/src/main`, `frontend/src`, `dispatcher-mcp/src`, then `backend/src/test`.

| Node | Classification | Reason | Evidence | Four checks |
|---|---|---|---|---|
| `com.serviceforge.service.TechnicianAvailabilityService#bookJob/4` | superseded (and test-only) | A 4-argument overload that only delegates to the 5-argument `bookJob` with `requiredSkill = null`. Production (`JobController#bookJob`) calls the 5-argument form. | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:81-83`, production call `backend/src/main/java/com/serviceforge/controller/JobController.java:65-70` | D clear (no reflection or lookup, no AMBIGUOUS edge touches it, `modernization/analyse/code-graph-raw.md:415` is its only edge); C clear (no annotation); T yes, called from `backend/src/test/java/com/serviceforge/service/TechnicianAvailabilityServiceTest.java:39` and `backend/src/test/java/com/serviceforge/service/Feature2DefinitionOfDoneTest.java:388`; X clear (not an endpoint, the controller does not expose a 4-argument path) |
| `com.serviceforge.model.Job#setStatus/1` | unreachable in production | No production code assigns a job status after construction. `JobStatus.COMPLETED` and `CANCELLED` are never assigned in production (`setStatus` has no caller in `backend/src/main`). The raw tool cleared it as "serialised DTO member", but `Job` is only a response body; the request bodies are `BookJobRequest` and `JsonNode`, and `Job` has no no-argument constructor, so Jackson does not call its setters. | `backend/src/main/java/com/serviceforge/model/Job.java:15-29`, `backend/src/main/java/com/serviceforge/model/Job.java:55-57`, `backend/src/main/java/com/serviceforge/controller/JobController.java:63` | D clear; C not applicable (residual risk: a Jackson module could be registered, not found, no config in `backend/src/main/resources/application.properties:1-5`); T yes (`backend/src/test/java/com/serviceforge/controller/Feature3DispatchDefinitionOfDoneTest.java`, `backend/src/test/java/com/serviceforge/service/Feature2DefinitionOfDoneTest.java`, per raw row); X clear (no endpoint changes job status, see endpoint list `modernization/analyse/code-graph-raw.md:19-35`) |
| `com.serviceforge.model.Technician#setName/1` | unreachable in production | No production caller; no endpoint creates or edits a technician (only three GET endpoints, `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:25`, `:30`, `:37`). `Technician` has no no-argument constructor. | `backend/src/main/java/com/serviceforge/model/Technician.java:12-21`, `backend/src/main/java/com/serviceforge/model/Technician.java:31-33` | D clear; C clear (same reasoning as above); T none (raw row: test refs none); X clear |
| `com.serviceforge.model.Technician#setRegion/1` | unreachable in production | Same as `setName`. | `backend/src/main/java/com/serviceforge/model/Technician.java:39-41` | D clear; C clear; T none; X clear |

**What the feature catalog must not cover:** a "change job status", "complete job", "cancel job" or "edit technician" capability. None exists in the code. Also do not catalogue the 4-argument `bookJob` as a separate behaviour; it is the same booking with no required skill. Nothing else survived as dead: the rest of the 29 unreached nodes are accounted for below.

Not excluded though unreached in the graph: `MockDataStore#seed` (see Test-only code).

## Test-only code

| Node | Production-reachable? | Tests that use it | Recommendation |
|---|---|---|---|
| `com.serviceforge.service.TechnicianAvailabilityService#bookJob/4` | no | `backend/src/test/java/com/serviceforge/service/TechnicianAvailabilityServiceTest.java:39`, `backend/src/test/java/com/serviceforge/service/Feature2DefinitionOfDoneTest.java:388` | Keep out of the catalog as a feature; keep as a test seam (the tests use it for convenience, so a rebuild must either keep the overload or update the tests). |
| `com.serviceforge.data.MockDataStore#seed/0` | **yes at run time**: `@PostConstruct` makes the Spring container call it at startup | `backend/src/test/java/com/serviceforge/controller/JobControllerTest.java:19`, `backend/src/test/java/com/serviceforge/service/TechnicianAvailabilityServiceTest.java:30`, `backend/src/test/java/com/serviceforge/controller/Feature2RestDefinitionOfDoneTest.java:23` | Not dead and not excluded. The graph has no edge for lifecycle annotations, so the raw tool saw only the test callers. It is the source of the seed data (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:60-82`) and must stay in scope as startup data. |

## False positives

The 27 raw `FALSE-POSITIVE` rows (`modernization/analyse/dead-code-candidates-raw.md:9-35`), grouped, each with the check that cleared it. The three rows that also appear in the Exclusion list are marked with an asterisk; the raw count of 27 is kept.

### Check C (framework-invoked or serialised, Jackson and Angular binding): DTO and model members

| Node | Evidence | Why it is cleared |
|---|---|---|
| `com.serviceforge.dto.ApiError#getMessage/0` | `backend/src/main/java/com/serviceforge/dto/ApiError.java:11` | getter serialised into every error body; the MCP client reads `message` (`dispatcher-mcp/src/backend.ts:84`) |
| `com.serviceforge.dto.BatchReservationResult#reservations/0` | `backend/src/main/java/com/serviceforge/dto/BatchReservationResult.java:5` | record component serialised as the batch response body |
| `com.serviceforge.dto.BookJobRequest#setCustomerName/1` | `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:36` | Jackson calls the setter when it deserialises the `@RequestBody` (`backend/src/main/java/com/serviceforge/controller/JobController.java:63`) |
| `com.serviceforge.dto.BookJobRequest#setEndTime/1` | `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:52` | same |
| `com.serviceforge.dto.BookJobRequest#setRequiredSkill/1` | `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:60` | same |
| `com.serviceforge.dto.BookJobRequest#setStartTime/1` | `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:44` | same |
| `com.serviceforge.dto.BookJobRequest#setTechnicianId/1` | `backend/src/main/java/com/serviceforge/dto/BookJobRequest.java:28` | same |
| `com.serviceforge.dto.JobAvailability.Conflict#endTime/0` | `backend/src/main/java/com/serviceforge/dto/JobAvailability.java:7` | record component serialised; the MCP schema requires it (`dispatcher-mcp/src/backend.ts:27`) |
| `com.serviceforge.dto.JobAvailability.Conflict#startTime/0` | `backend/src/main/java/com/serviceforge/dto/JobAvailability.java:7` | same |
| `com.serviceforge.dto.JobAvailability#conflicts/0` | `backend/src/main/java/com/serviceforge/dto/JobAvailability.java:6` | serialised; read by MCP (`dispatcher-mcp/src/index.ts:60`) |
| `com.serviceforge.dto.JobAvailability#technicianId/0` | `backend/src/main/java/com/serviceforge/dto/JobAvailability.java:6` | serialised; checked by MCP (`dispatcher-mcp/src/index.ts:54`) |
| `com.serviceforge.dto.ReservationResult#currentStatus/0` | `backend/src/main/java/com/serviceforge/dto/ReservationResult.java:6` | serialised; read by the Angular screen (`frontend/src/app/parts-reservation/parts-reservation.component.ts:60`) |
| `com.serviceforge.dto.ReservationResult#originalResult/0` | `backend/src/main/java/com/serviceforge/dto/ReservationResult.java:6` | serialised; read by the Angular screen (`frontend/src/app/parts-reservation/parts-reservation.component.ts:60`) |
| `com.serviceforge.model.Job#getCustomerName/0` | `backend/src/main/java/com/serviceforge/model/Job.java:39` | getter serialised in job JSON; typed in `frontend/src/app/models/job.model.ts:6` |
| `com.serviceforge.model.Job#getRequiredSkill/0` | `backend/src/main/java/com/serviceforge/model/Job.java:59` | serialised; the MCP server reads `requiredSkill` (`dispatcher-mcp/src/index.ts:50`) |
| `com.serviceforge.model.Job#setStatus/1` * | `backend/src/main/java/com/serviceforge/model/Job.java:55` | raw heuristic cleared it; my reading is that it is not Jackson-called, so it is listed in the Exclusion list |
| `com.serviceforge.model.Reservation#notes/0` | `backend/src/main/java/com/serviceforge/model/Reservation.java:5` | record component serialised; typed in `frontend/src/app/models/reservation.model.ts:18` |
| `com.serviceforge.model.Reservation#requestId/0` | `backend/src/main/java/com/serviceforge/model/Reservation.java:5` | serialised; in the MCP schema (`dispatcher-mcp/src/backend.ts:19`) |
| `com.serviceforge.model.Technician#getRegion/0` | `backend/src/main/java/com/serviceforge/model/Technician.java:35` | serialised; read by MCP (`dispatcher-mcp/src/index.ts:58`) |
| `com.serviceforge.model.Technician#getSkills/0` | `backend/src/main/java/com/serviceforge/model/Technician.java:43` | serialised; read by MCP (`dispatcher-mcp/src/index.ts:50`) |
| `com.serviceforge.model.Technician#setName/1` * | `backend/src/main/java/com/serviceforge/model/Technician.java:31` | see Exclusion list |
| `com.serviceforge.model.Technician#setRegion/1` * | `backend/src/main/java/com/serviceforge/model/Technician.java:39` | see Exclusion list |

### Check C (enums used as field types)

| Node | Evidence | Why it is cleared |
|---|---|---|
| `com.serviceforge.model.JobStatus` | `backend/src/main/java/com/serviceforge/model/JobStatus.java:3` | type of `Job.status` (`backend/src/main/java/com/serviceforge/model/Job.java:12`) and compared in production (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:52`). Only its values `COMPLETED` and `CANCELLED` have no production assignment. |
| `com.serviceforge.model.ReservationStatus` | `backend/src/main/java/com/serviceforge/model/ReservationStatus.java:3` | assigned in production (`backend/src/main/java/com/serviceforge/service/ReservationService.java:103`, `:198`, `:226`, `:242`) |
| `frontend/src/app/models/job.model.ts::JobStatus` | `frontend/src/app/models/job.model.ts:1` | type alias used by `Job.status` (`frontend/src/app/models/job.model.ts:9`); erased at compile time |
| `frontend/src/app/models/reservation.model.ts::ReservationStatus` | `frontend/src/app/models/reservation.model.ts:1` | type alias used by `Reservation.status` and `ReservationResult.currentStatus` (`frontend/src/app/models/reservation.model.ts:19`, `:33`) |

### Check C (framework-managed annotation)

| Node | Evidence | Why it is cleared |
|---|---|---|
| `com.serviceforge.ServiceForgeApplication#corsConfigurer/0` | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:16` | `@Bean` method that Spring invokes to build the CORS configuration (`backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:16-26`) |

Row count: 22 + 4 + 1 = 27, equal to the raw count (`modernization/analyse/dead-code-candidates-raw.md:5`). Checks D (dynamic dispatch) and X (called from outside) were clear on every row per the raw table (`modernization/analyse/dead-code-candidates-raw.md:9-35`). For X the DTO and model members are called by external clients through the HTTP endpoints and MCP tools (`modernization/analyse/code-graph-raw.md:19-41`), which is the reason the Jackson clearance holds.

## Verification log

| Raw row | Opened | Conclusion |
|---|---|---|
| `TEST-ONLY` `com.serviceforge.service.TechnicianAvailabilityService#bookJob/4` | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:80-83`; grep `bookJob(` over `backend/src/main` (3 hits: the two declarations and the controller's 5-argument call, `backend/src/main/java/com/serviceforge/controller/JobController.java:65`); grep over `backend/src/test` (callers at `backend/src/test/java/com/serviceforge/service/TechnicianAvailabilityServiceTest.java:39` and others); `frontend/src` and `dispatcher-mcp/src` call only the HTTP endpoint | Confirmed production-unreachable; classified superseded by `bookJob/5`; excluded from the catalog as a distinct behaviour, kept as a test seam. |
| `TEST-ONLY` `com.serviceforge.data.MockDataStore#seed/0` | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:60-82` (annotation `@PostConstruct` at line 60, import at `backend/src/main/java/com/serviceforge/data/MockDataStore.java:10`, bean stereotype `@Component` at line 26); grep `.seed(` over `backend/src` (only test callers, no production call) | Not dead: the container invokes it at startup. Check C clears it. Raw verdict overturned, kept out of the exclusion list. |
| `CANDIDATE` rows | none exist (`modernization/analyse/dead-code-candidates-raw.md:5`: 0 candidates) | nothing to verify |
| Additional (not required by the raw verdicts) `FALSE-POSITIVE` `Job#setStatus/1`, `Technician#setName/1`, `Technician#setRegion/1` | `backend/src/main/java/com/serviceforge/model/Job.java:15-29` and `backend/src/main/java/com/serviceforge/model/Technician.java:12-21` (no no-argument constructor); grep `setStatus|setName|setRegion` over `backend/src/main`, `frontend/src`, `dispatcher-mcp/src` (only the declarations); `backend/src/main/java/com/serviceforge/controller/JobController.java:63` and `backend/src/main/java/com/serviceforge/controller/ReservationController.java:49`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:63`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:89` (request bodies are `BookJobRequest` or `JsonNode`, never `Job` or `Technician`) | Unreachable in production; moved to the Exclusion list while the raw false-positive count stays 27. |
| Additional `FALSE-POSITIVE` `Job#getRequiredSkill/0`, `Job#getCustomerName/0`, `Technician#getRegion/0`, `Technician#getSkills/0` | grep for the same names in `backend/src/main`; MCP reads at `dispatcher-mcp/src/index.ts:50`, `:58` | no Java caller, but serialised and consumed through HTTP by the MCP server and typed in the frontend; clearance holds (check X). |

Residual risk: the graph is blind to reflection and to Jackson, and the coverage map is a name match, not a coverage run (`modernization/analyse/coverage-map-raw.md:5`). The exclusions above are judgements about the absence of a production caller, supported by the searches listed, not by execution.

## Suspected injection

None found.
