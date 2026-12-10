# Dependency Map

Status: draft

## Ecosystems

Maven (1 manifest: `backend/pom.xml`) and npm (2 manifests: `frontend/package.json`, `dispatcher-mcp/package.json`). Not present at this checkpoint: NuGet, pip, Go, Cargo, Gradle (`modernization/scan/dependency-map-raw.md`). Java language level 17 (`backend/pom.xml:21`).

## Declared dependencies

Totals from the raw file: 23 declared (4 Maven, 19 npm). Transitive dependencies are in the lock files, not listed.

| Ecosystem | Dependency | Declared | Scope | Evidence |
|---|---|---|---|---|
| Maven | `org.springframework.boot:spring-boot-starter-parent` | 3.2.5 | parent | `backend/pom.xml:9` |
| Maven | `spring-boot-starter-web` | BOM-managed | compile | `backend/pom.xml:27` |
| Maven | `spring-boot-starter-validation` | BOM-managed | compile | `backend/pom.xml:31` |
| Maven | `spring-boot-starter-test` | BOM-managed | test | `backend/pom.xml:35` |
| npm (frontend) | `@angular/animations`, `common`, `compiler`, `core`, `forms`, `platform-browser`, `platform-browser-dynamic`, `router` | ^17.3.0 | runtime | `frontend/package.json:10-17` |
| npm (frontend) | `rxjs` | ~7.8.0 | runtime | `frontend/package.json:18` |
| npm (frontend) | `tslib` | ^2.3.0 | runtime | `frontend/package.json:19` |
| npm (frontend) | `zone.js` | ~0.14.4 | runtime | `frontend/package.json:20` |
| npm (frontend) | `@angular-devkit/build-angular` | ^17.3.0 | dev | `frontend/package.json:23` |
| npm (frontend) | `@angular/cli` | ^17.3.0 | dev | `frontend/package.json:24` |
| npm (frontend) | `@angular/compiler-cli` | ^17.3.0 | dev | `frontend/package.json:25` |
| npm (frontend) | `typescript` | ~5.4.2 | dev | `frontend/package.json:26` |
| npm (mcp) | `@modelcontextprotocol/sdk` | ^1.27.1 | runtime | `dispatcher-mcp/package.json:11` |
| npm (mcp) | `zod` | ^3.25.0 | runtime | `dispatcher-mcp/package.json:12` |
| npm (mcp) | `@types/node` | ^22.0.0 | dev | `dispatcher-mcp/package.json:15` |
| npm (mcp) | `typescript` | ^5.8.0 | dev | `dispatcher-mcp/package.json:16` |

## Pinned versions

Resolved versions come from the lock files via the raw file.

| Dependency | Resolved | Evidence |
|---|---|---|
| spring-boot-starter-parent | 3.2.5 | `backend/pom.xml:9` |
| Angular runtime packages (animations, common, compiler, core, forms, platform-browser, platform-browser-dynamic, router) | 17.3.12 | `frontend/package.json:10-17` |
| `@angular-devkit/build-angular`, `@angular/cli` | 17.3.17 | `frontend/package.json:23-24` |
| `@angular/compiler-cli` | 17.3.12 | `frontend/package.json:25` |
| `rxjs` | 7.8.2 | `frontend/package.json:18` |
| `tslib` | 2.9.1 | `frontend/package.json:19` |
| `zone.js` | 0.14.10 | `frontend/package.json:20` |
| frontend `typescript` | 5.4.5 | `frontend/package.json:26` |
| `@modelcontextprotocol/sdk` | 1.32.2 | `dispatcher-mcp/package.json:11` |
| `zod` | 3.25.76 | `dispatcher-mcp/package.json:12` |
| `@types/node` | 22.20.7 | `dispatcher-mcp/package.json:15` |
| mcp `typescript` | 5.9.3 | `dispatcher-mcp/package.json:16` |

**Not resolved:** the three BOM-managed Maven versions (`spring-boot-starter-web`, `spring-boot-starter-validation`, `spring-boot-starter-test`) could not be resolved offline (`backend/pom.xml:27`, `backend/pom.xml:31`, `backend/pom.xml:35`). They follow the parent 3.2.5 BOM; the concrete transitive versions are NEEDS-EVIDENCE.

## Observations

- No database, ORM, security, logging or HTTP-client dependency is declared in the backend (`backend/pom.xml:24-38`).
- Two different TypeScript majors/minors are used across projects (`frontend/package.json:26`, `dispatcher-mcp/package.json:16`).
- The frontend lists no test runner in its manifest (`frontend/package.json:22-27`); the only frontend test file is `frontend/test/feature-2-screen.test.cjs` (`modernization/scan/source-inventory-raw.md`).
- Direct dependencies with audit findings are in `cve-sast-secrets-report.md`.
