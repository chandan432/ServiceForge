# 02 System context

Status: draft

## Summary

C4 level 1. The system boundary holds three deployable units (`Frontend SPA`, `Backend API`, `Dispatcher MCP Server`; detailed in `03-containers.md`). Two actors touch it: the Dispatcher in a browser and an MCP host (AI assistant) over stdio. The code calls **no third-party system**: the only outbound HTTP calls are from the frontend and the MCP server to the backend of the same system. Not found in source code: any external API, database, queue, e-mail or identity provider (searched: `fetch(`, `HttpClient`, `RestTemplate`, `WebClient`, `jdbc`, `smtp` in `backend/src/main`, `frontend/src`, `dispatcher-mcp/src`; the only HTTP clients are `frontend/src/app/services/reservation.service.ts:14` and `dispatcher-mcp/src/backend.ts:57`).

## Context diagram

```mermaid
flowchart LR
  D["Dispatcher (browser user)"]
  H["MCP host (AI assistant)"]
  subgraph SF["ServiceForge system boundary"]
    F["Frontend SPA"]
    B["Backend API"]
    M["Dispatcher MCP Server"]
  end
  D -->|"HTTP page, INFERRED"| F
  F -->|"REST/JSON, INFERRED"| B
  H -->|"MCP over stdio, EXTRACTED"| M
  M -->|"REST/JSON, INFERRED"| B
```

## Traceability

| Element | Source | Evidence |
|---|---|---|
| Dispatcher (browser user) | `frontend/src/app/app.component.html:1-6` | page the user opens (heading, calendar, parts screen) |
| MCP host (AI assistant) | `dispatcher-mcp/src/index.ts:166` | server connects a stdio transport, so a host spawns it |
| Frontend SPA | `frontend/src/main.ts:1-5` | Angular bootstrap |
| Backend API | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:9-14` | Spring Boot main |
| Dispatcher MCP Server | `dispatcher-mcp/src/index.ts:9-10` | `McpServer` named `serviceforge-dispatcher` |
| Arrow Dispatcher to Frontend SPA | `frontend/src/app/app.component.html:1-6` | browser-rendered page; transport not shown in code (INFERRED) |
| Arrow Frontend SPA to Backend API | `frontend/src/app/services/reservation.service.ts:14`, `frontend/src/app/services/technician.service.ts:16`, `frontend/src/environments/environment.ts:3` | `HttpClient` calls to `http://localhost:8080/api`; graph edge HTTP INFERRED (`modernization/analyse/code-graph-raw.md:503-510`) |
| Arrow MCP host to Dispatcher MCP Server | `dispatcher-mcp/src/index.ts:166` | `StdioServerTransport` |
| Arrow Dispatcher MCP Server to Backend API | `dispatcher-mcp/src/backend.ts:57-63`, `dispatcher-mcp/src/index.ts:9` | `fetch` to `SERVICEFORGE_BASE_URL`, default `http://localhost:8080`; graph edges HTTP INFERRED (`modernization/analyse/code-graph-raw.md:511-520`) |
| System boundary | `modernization/scan/technology-context.md:16-18` | three independent projects, one repository |

## External systems the code calls

None outside the boundary (see Summary for the searches). The MCP host is a client of the system, not a system the code calls.

## Out of scope for the as-is system

- Anything in `pipeline/`, `docs/`, `memory_pipeline/`, `scripts/`, `plugins/`, `training/` (forward-engineering factory, `modernization/README.md:6-7`).
- Container images and infrastructure-as-code: none present (`modernization/scan/cve-sast-secrets-report-raw.md:115-118`).
- Maven dependency CVEs were not scanned (`modernization/scan/cve-sast-secrets-report-raw.md:117`).

## Open questions

- Which MCP host and which model run the assistant: Not found in source code (searched: `host`, `model` in `dispatcher-mcp/src`); the tool text only refers to "the host" (`dispatcher-mcp/src/index.ts:82`).
- Transport security: every address in the code is plain `http://localhost` (`frontend/src/environments/environment.ts:3`, `dispatcher-mcp/src/index.ts:9`); production topology is NEEDS-EVIDENCE.
