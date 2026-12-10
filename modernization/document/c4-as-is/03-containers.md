# 03 Containers

Status: draft

## Summary

Three deployable units, each with its own manifest (`backend/pom.xml`, `frontend/package.json`, `dispatcher-mcp/package.json`; `modernization/scan/technology-context.md:16-18`): the `Backend API` (Java 17, Spring Boot 3.2.5, port 8080), the `Frontend SPA` (Angular 17.3) and the `Dispatcher MCP Server` (Node >= 20, MCP SDK over stdio). The only data store is `MockDataStore`, an in-memory object inside the `Backend API`; there is no database. No Dockerfile, compose file or deployment descriptor exists in the subject (see `08-cicd.md`).

## Container diagram

```mermaid
flowchart LR
  D["Dispatcher (browser user)"]
  H["MCP host (AI assistant)"]
  F["Frontend SPA<br/>Angular 17.3, TypeScript"]
  M["Dispatcher MCP Server<br/>Node >=20, MCP SDK, zod"]
  subgraph B["Backend API<br/>Java 17, Spring Boot 3.2.5, port 8080"]
    S[("MockDataStore<br/>in-memory")]
  end
  D -->|"browser"| F
  F -->|"HTTP/JSON /api, INFERRED"| B
  H -->|"MCP stdio, EXTRACTED"| M
  M -->|"HTTP/JSON, 5000 ms timeout, INFERRED"| B
```

## Container catalogue

| Container | Technology | Owned data | Listens / entry | Source |
|---|---|---|---|---|
| `Backend API` | Java 17, Spring Boot 3.2.5 (web, validation) | `MockDataStore` (technicians, jobs, inventory snapshot, idempotency ledgers) | HTTP 8080, `/api/**` | `backend/pom.xml:7-12`, `backend/pom.xml:21`, `backend/src/main/resources/application.properties:2` |
| `Frontend SPA` | Angular 17.3, TypeScript ~5.4.2, RxJS ~7.8 | none (holds only component fields) | `ng serve` (dev server; port 4200 is the CORS origin the backend allows) | `frontend/package.json:4-7`, `frontend/package.json:10-26`, `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:22` |
| `Dispatcher MCP Server` | Node >= 20, `@modelcontextprotocol/sdk` ^1.27.1, `zod` ^3.25.0, TypeScript ^5.8.0 | none persisted | stdio | `dispatcher-mcp/package.json:6-20`, `dispatcher-mcp/src/index.ts:166` |

## Protocols between containers

| From | To | Protocol | Detail | Confidence | Source |
|---|---|---|---|---|---|
| `Frontend SPA` | `Backend API` | HTTP/JSON | base URL `http://localhost:8080/api`; five reservation calls and three technician/job calls | INFERRED | `frontend/src/environments/environment.ts:3`, `frontend/src/app/services/reservation.service.ts:14-30`, `frontend/src/app/services/technician.service.ts:16-24` |
| `Dispatcher MCP Server` | `Backend API` | HTTP/JSON, GET for reads and POST for writes; 5000 ms timeout; redirects refused | INFERRED | `dispatcher-mcp/src/backend.ts:53-63` |
| MCP host | `Dispatcher MCP Server` | MCP over stdio | EXTRACTED | `dispatcher-mcp/src/index.ts:166` |
| Browser | `Backend API` | CORS: `/api/**`, origin `http://localhost:4200`, methods GET, POST, PUT, DELETE, OPTIONS | EXTRACTED | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:20-24` |

## Traceability

| Element | Source | Evidence |
|---|---|---|
| Dispatcher (browser user) | `frontend/src/app/app.component.html:1-6` | page the user opens |
| MCP host (AI assistant) | `dispatcher-mcp/src/index.ts:166` | stdio transport |
| Frontend SPA | `frontend/src/app/app.module.ts:10-23` | `AppModule` declares the three components and bootstraps `AppComponent` |
| Dispatcher MCP Server | `dispatcher-mcp/src/index.ts:10` | `new McpServer({ name: "serviceforge-dispatcher", version: "1.0.0" })` |
| Backend API | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:9-14` | `@SpringBootApplication` and `main` |
| MockDataStore | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:26-31` | `@Component` with in-memory lists and an `AtomicLong` |
| Arrow Dispatcher to Frontend SPA | `frontend/src/app/app.component.html:1-6` | browser-rendered page (INFERRED) |
| Arrow Frontend SPA to Backend API | `frontend/src/app/services/reservation.service.ts:14`, `frontend/src/app/services/technician.service.ts:16` | HTTP INFERRED, `modernization/analyse/code-graph-raw.md:503-510` |
| Arrow MCP host to Dispatcher MCP Server | `dispatcher-mcp/src/index.ts:166` | EXTRACTED |
| Arrow Dispatcher MCP Server to Backend API | `dispatcher-mcp/src/backend.ts:57-63` | HTTP INFERRED, `modernization/analyse/code-graph-raw.md:511-520` |
| Backend API contains MockDataStore | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:33` | constructor-injected store (EXTRACTED, `modernization/analyse/code-graph-raw.md:427-429`) |

## Operational facts

- The backend's `serviceforge.cors.allowed-origin` property exists (`backend/src/main/resources/application.properties:5`) but no code reads it: Not found in source code (searched: `allowed-origin`, `@Value`, `@ConfigurationProperties` in `backend/src`; the only match is the property line). The origin in force is the literal at `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:22`.
- Container state is lost on restart (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:22-25`).
- Build and start commands that exist: `mvn spring-boot:run` is implied by the plugin at `backend/pom.xml:42-45`; `npm start` runs `ng serve` (`frontend/package.json:5`); `npm run build` then `npm start` runs `dist/index.js` for the MCP server (`dispatcher-mcp/package.json:7-8`).

## Open questions

- Deployment topology, ports other than 8080, and hosting: Not found in source code (searched: `Dockerfile`, `*.yml`, `*.yaml`, `*.tf` under `backend/`, `frontend/`, `dispatcher-mcp/`; none).
- Frontend production serving: only the dev server script exists (`frontend/package.json:4-7`); production hosting is NEEDS-EVIDENCE.
