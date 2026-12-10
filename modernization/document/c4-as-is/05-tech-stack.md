# 05 Technology

Status: draft

## Summary

Three stacks, one per manifest, no other ecosystem (`modernization/scan/dependency-map-raw.md:5`): Java 17 / Spring Boot 3.2.5 for the `Backend API`, Angular 17.3 / TypeScript ~5.4 for the `Frontend SPA`, Node >= 20 / MCP SDK / zod / TypeScript ^5.8 for the `Dispatcher MCP Server`. 23 dependencies are declared (4 Maven, 19 npm; `modernization/scan/dependency-map-raw.md:33`). Maven managed versions are not resolved offline (`modernization/scan/dependency-map-raw.md:10-12`). No database, cache, message broker or container runtime is declared.

## Backend API

| Item | Declared | Resolved | Source |
|---|---|---|---|
| Language level | Java 17 | n/a | `backend/pom.xml:21` |
| Parent | `spring-boot-starter-parent` 3.2.5 | 3.2.5 | `backend/pom.xml:7-12` |
| `spring-boot-starter-web` | managed by parent BOM | not resolved offline | `backend/pom.xml:25-28` |
| `spring-boot-starter-validation` | managed by parent BOM | not resolved offline | `backend/pom.xml:29-32` |
| `spring-boot-starter-test` (test) | managed by parent BOM | not resolved offline | `backend/pom.xml:33-37` |
| Build plugin | `spring-boot-maven-plugin` | n/a | `backend/pom.xml:42-45` |
| Artifact | `com.serviceforge:serviceforge-backend:0.1.0` | n/a | `backend/pom.xml:14-16` |
| Server port | 8080 | n/a | `backend/src/main/resources/application.properties:2` |

## Frontend SPA

| Package | Declared | Resolved (lock) | Source |
|---|---|---|---|
| `@angular/animations`, `common`, `compiler`, `core`, `forms`, `platform-browser`, `platform-browser-dynamic`, `router` | ^17.3.0 | 17.3.12 | `frontend/package.json:10-17`, `modernization/scan/dependency-map-raw.md:13-20` |
| `rxjs` | ~7.8.0 | 7.8.2 | `frontend/package.json:18`, `modernization/scan/dependency-map-raw.md:21` |
| `tslib` | ^2.3.0 | 2.9.1 | `frontend/package.json:19`, `modernization/scan/dependency-map-raw.md:22` |
| `zone.js` | ~0.14.4 | 0.14.10 | `frontend/package.json:20`, `modernization/scan/dependency-map-raw.md:23` |
| `@angular-devkit/build-angular` (dev) | ^17.3.0 | 17.3.17 | `frontend/package.json:23`, `modernization/scan/dependency-map-raw.md:24` |
| `@angular/cli` (dev) | ^17.3.0 | 17.3.17 | `frontend/package.json:24`, `modernization/scan/dependency-map-raw.md:25` |
| `@angular/compiler-cli` (dev) | ^17.3.0 | 17.3.12 | `frontend/package.json:25`, `modernization/scan/dependency-map-raw.md:26` |
| `typescript` (dev) | ~5.4.2 | 5.4.5 | `frontend/package.json:26`, `modernization/scan/dependency-map-raw.md:27` |

Module system: a classic `NgModule` (`frontend/src/app/app.module.ts:10-23`) with `HttpClientModule` and `FormsModule` (`frontend/src/app/app.module.ts:18-19`). API base URL is a hard-coded constant (`frontend/src/environments/environment.ts:3`).

## Dispatcher MCP Server

| Package | Declared | Resolved (lock) | Source |
|---|---|---|---|
| `@modelcontextprotocol/sdk` | ^1.27.1 | 1.32.2 | `dispatcher-mcp/package.json:11`, `modernization/scan/dependency-map-raw.md:28` |
| `zod` | ^3.25.0 | 3.25.76 | `dispatcher-mcp/package.json:12`, `modernization/scan/dependency-map-raw.md:29` |
| `@types/node` (dev) | ^22.0.0 | 22.20.7 | `dispatcher-mcp/package.json:15`, `modernization/scan/dependency-map-raw.md:30` |
| `typescript` (dev) | ^5.8.0 | 5.9.3 | `dispatcher-mcp/package.json:16`, `modernization/scan/dependency-map-raw.md:31` |
| Node engine | >=20 | n/a | `dispatcher-mcp/package.json:18-20` |
| Module type | ES modules | n/a | `dispatcher-mcp/package.json:5` |

The server announces itself as `serviceforge-dispatcher` 1.0.0 (`dispatcher-mcp/src/index.ts:10`) and reads `SERVICEFORGE_BASE_URL` (`dispatcher-mcp/src/index.ts:9`).

## Cross-container version notes

TypeScript differs between the two npm projects: ~5.4.2 (frontend) and ^5.8.0 (MCP), resolved 5.4.5 and 5.9.3 (`modernization/scan/dependency-map-raw.md:27`, `modernization/scan/dependency-map-raw.md:31`). Lock files exist for both (`frontend/package-lock.json:1-12334`, `dispatcher-mcp/package-lock.json:1-1266`; line counts from `modernization/scan/source-inventory-raw.md:67`, `modernization/scan/source-inventory-raw.md:75`).

## Traceability

No diagram; every row above carries its source. Counts from `modernization/scan/dependency-map-raw.md:33` and `modernization/scan/source-inventory-raw.md:25` (45 production files, 1889 lines).

## Open questions

- Resolved versions of the Spring Boot starters and their transitive libraries: NEEDS-EVIDENCE (no offline resolver; `modernization/scan/dependency-map-raw.md:10-12`).
- Runtime Java and Node versions in use: Not found in source code (searched: `.nvmrc`, `.tool-versions`, `Dockerfile` in the three projects; only `java.version` at `backend/pom.xml:21` and `engines` at `dispatcher-mcp/package.json:18-20`).
