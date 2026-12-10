# Bounded context: Dispatcher integration (MCP server)

Status: draft. Evidence tier: tier-1 (`modernization/analyse/code-graph-raw.md:5`).

## Responsibility

A separate Node/TypeScript process that exposes the backend to an AI host over the Model Context Protocol on stdio: three tools, two resources, one prompt (`dispatcher-mcp/src/index.ts:39`, `dispatcher-mcp/src/index.ts:71`, `dispatcher-mcp/src/index.ts:81`, `dispatcher-mcp/src/index.ts:93`, `dispatcher-mcp/src/index.ts:105`, `dispatcher-mcp/src/index.ts:153`, `dispatcher-mcp/src/index.ts:166`). It owns no business state; it is an anti-corruption layer that validates every backend response against zod schemas (`dispatcher-mcp/src/backend.ts:6-28`, `dispatcher-mcp/src/backend.ts:92-97`). The only module edges into the backend are HTTP edges from `dispatcher-mcp/src/index.ts` to `com.serviceforge.controller` (10 edges, `modernization/analyse/code-graph-raw.md:534`).

## Owned types and data

| Item | Evidence |
|---|---|
| `Backend` HTTP client (5000 ms timeout, GET or POST only, redirects rejected) | `dispatcher-mcp/src/backend.ts:36-99`, `dispatcher-mcp/src/backend.ts:53`, `dispatcher-mcp/src/backend.ts:58-62` |
| `BackendError` (`code`, `message`, optional `status`) | `dispatcher-mcp/src/backend.ts:30-34` |
| zod schemas `jobSchema`, `technicianSchema`, `partSchema`, `reservationSchema`, `reservationResultSchema`, `conflictsSchema`, `statusSchema` | `dispatcher-mcp/src/backend.ts:6-28` |
| `reserveInput`, `reserveOutput`, `availabilityOutput` | `dispatcher-mcp/src/index.ts:11-24` |
| `BriefJob` (shape of the dispatch brief) | `dispatcher-mcp/src/index.ts:121-125` |
| Base URL from `SERVICEFORGE_BASE_URL`, default `http://localhost:8080` | `dispatcher-mcp/src/index.ts:9` |

## Public surface

| Kind | Name | Behaviour | Evidence |
|---|---|---|---|
| tool (read-only) | `get_technician_availability` | for a SCHEDULED job, lists technicians (all with the required skill, or one given id) with `available` = no conflicts | `dispatcher-mcp/src/index.ts:39-69` |
| tool (read-only) | `get_part_stock` | `GET /api/parts/{sku}` | `dispatcher-mcp/src/index.ts:71-79` |
| tool (write) | `reserve_part_for_job` | `POST /api/reservations`; `created` = HTTP 201 | `dispatcher-mcp/src/index.ts:81-90` |
| resource | `serviceforge://catalog/parts` | sorted, first 100 parts, `truncated` flag | `dispatcher-mcp/src/index.ts:92-102` |
| resource | `serviceforge://session/dispatch-brief` | today's SCHEDULED jobs overlapping 12:00-18:00 with HELD/CONFIRMED reservations, capped below 2048 bytes | `dispatcher-mcp/src/index.ts:104-151` |
| prompt | `prep-job-dispatch` | text instructing a human-reviewed plan; argument `jobId` matches `^[1-9]\d*$` | `dispatcher-mcp/src/index.ts:153-164` |

## Dependencies on other contexts

- **Scheduling (HTTP, read):** `/api/jobs/{id}`, `/api/technicians`, `/api/technicians/{id}`, `/api/jobs/{id}/availability/{tech}`, `/api/jobs` (`dispatcher-mcp/src/index.ts:46`, `dispatcher-mcp/src/index.ts:49`, `dispatcher-mcp/src/index.ts:51`, `dispatcher-mcp/src/index.ts:53`, `dispatcher-mcp/src/index.ts:109`, `dispatcher-mcp/src/index.ts:120`).
- **Parts Reservation (HTTP, read and write):** `/api/parts/{sku}`, `/api/parts`, `/api/reservations`, `/api/jobs/{id}/reservations` (`dispatcher-mcp/src/index.ts:77`, `dispatcher-mcp/src/index.ts:97`, `dispatcher-mcp/src/index.ts:87`, `dispatcher-mcp/src/index.ts:133`).
- Backend error bodies are trusted only for status 400, 403, 404, 409 with a `message` string (`dispatcher-mcp/src/backend.ts:83-87`); `ApiError` has a `message` field (`backend/src/main/java/com/serviceforge/dto/ApiError.java:5`).
- Note on the graph: the raw file lists `http:GET /api/reservations (no matching backend endpoint)` at `dispatcher-mcp/src/index.ts:87` (`modernization/analyse/code-graph-raw.md:651`). The call there is a POST (`dispatcher-mcp/src/backend.ts:58`, write mode chosen when a body is passed), and `POST /api/reservations` exists (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:48`). The terminal row is a method-inference artefact, not a missing endpoint.
