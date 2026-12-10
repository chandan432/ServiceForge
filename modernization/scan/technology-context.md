# Technology Context

Status: draft

## Detected stacks

| Stack | Evidence |
|---|---|
| Java 17 | `backend/pom.xml:21` |
| Spring Boot 3.2.5 (parent POM) | `backend/pom.xml:7-12` |
| Spring Web and Validation starters | `backend/pom.xml:25-32` |
| Angular 17.3 (TypeScript ~5.4.2) | `frontend/package.json:10-17`, `frontend/package.json:26` |
| Node MCP server (stdio transport, `@modelcontextprotocol/sdk`, `zod`, TypeScript ^5.8.0, Node >=20) | `dispatcher-mcp/package.json:10-20`, `dispatcher-mcp/src/index.ts:166` |
| In-memory mock data, no database | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:66-68` (seeded technicians); no persistence dependency in `backend/pom.xml:24-38` |

## Repository shape

Three independent projects in one repository, each with its own manifest: `backend/pom.xml`, `frontend/package.json`, `dispatcher-mcp/package.json`. Totals: 45 production files, 1889 lines (`modernization/scan/source-inventory-raw.md`). Backend is package-by-layer (controller, data, service, dto, model).

## Components

- **Backend REST API** on port 8080 (`backend/src/main/resources/application.properties:2`). Controllers: `backend/src/main/java/com/serviceforge/controller/JobController.java:21-23` (`/api/jobs`), `backend/src/main/java/com/serviceforge/controller/TechnicianController.java:16` (`/api/technicians`), `backend/src/main/java/com/serviceforge/controller/ReservationController.java:33-92` (`/api/parts`, `/api/reservations`, `/api/jobs/{jobId}/reservations`).
- **Frontend SPA** calling `http://localhost:8080/api` (`frontend/src/environments/environment.ts:3`), two screens: `frontend/src/app/technician-calendar/technician-calendar.component.ts` and `frontend/src/app/parts-reservation/parts-reservation.component.ts`.
- **Dispatcher MCP server**: three tools (`get_technician_availability`, `get_part_stock`, `reserve_part_for_job`) at `dispatcher-mcp/src/index.ts:39`, `dispatcher-mcp/src/index.ts:71`, `dispatcher-mcp/src/index.ts:81`; two resources at `dispatcher-mcp/src/index.ts:93` and `dispatcher-mcp/src/index.ts:105`; one prompt at `dispatcher-mcp/src/index.ts:153`. Backend base URL from `SERVICEFORGE_BASE_URL`, default `http://localhost:8080` (`dispatcher-mcp/src/index.ts:9`).
- **CORS**: `/api/**` allows origin `http://localhost:4200` (`backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:21-23`).

## Adapter chosen

Three adapters, one per manifest: Maven/Spring Boot adapter for `backend/`, npm/Angular adapter for `frontend/`, npm/Node-MCP adapter for `dispatcher-mcp/`. Selected from the manifests below; no other ecosystems exist (raw dependency map: NuGet, pip, Go, Cargo, Gradle not present).

## Detection status

| Stack | Status | Decided by |
|---|---|---|
| Spring Boot | confirmed | `backend/pom.xml:9-10` |
| Angular | confirmed | `frontend/package.json:13` |
| Node MCP server | confirmed | `dispatcher-mcp/package.json:11` |
| Database | unknown (none detected) | Not found in source code (searched `backend/pom.xml` dependencies for JDBC/JPA starters; none at `backend/pom.xml:24-38`) |
