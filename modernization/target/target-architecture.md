# Target architecture

Status: draft (agent-written; a person approves at the gate). Every claim carries a tag: `[Confirmed fact]` (cited to an E1 document or `path:L`), `[Target intention]` (a to-be decision, no citation expected) or `[ASSUMPTION]` (a gap in the inputs, carried to §8).

## 1. Purpose and Summary

[Target intention] Rebuild ServiceForge on Java 21 and React with the function and the REST contract unchanged (UP-01, UP-02, UP-05), keeping in-memory data (UP-03) and the Node/TypeScript MCP adapter (UP-04).

[Confirmed fact] The legacy is three deployable units, `Backend API`, `Frontend SPA` and `Dispatcher MCP Server`, with one in-memory store inside the backend and no database (`modernization/document/c4-as-is/03-containers.md`, Summary).

[Target intention] The target keeps the same three containers and changes the stack of two: `Backend API` (Java 17 and Spring Boot 3.2.5 to Java 21 and the current Spring Boot 3.x line) and `Frontend SPA` (Angular 17.3 to React with TypeScript). `Dispatcher MCP Server` keeps its stack and contracts and only has its vulnerable dependency upgraded. The backend is one deployable with two internal modules (Scheduling, Parts Reservation), because the contexts share one lock and one store (ADR-001, ADR-003).

[Target intention] What the design adds, all argued as new scope and none touching `/api`: structured logging, a health endpoint outside `/api`, configurable CORS origin, Dockerfiles, CI gates for CVEs, lint and tests (ADR-010, ADR-011, ADR-012).

[ASSUMPTION] **The guardrails are generic.** No enterprise guideline was supplied, so five generic guardrails (`modernization/target/guardrails.md`) were applied and all are ASSUMPTION.

## 2. Scope and Constraints

Provenance (each on its own line):

- **Graph tier:** `tier-1` AST (tree-sitter), 237 nodes, 481 edges, 31 entry points, 32 AMBIGUOUS edges that I do not rely on. [Confirmed fact] (`modernization/analyse/code-graph.md`, Evidence tier; `modernization/analyse/code-graph-raw.md:5`)
- **Skill file:** `.claude/skills/e2-target-architecture/SKILL.md`, `.claude/skills/e2-adr-writing/SKILL.md`, `.claude/skills/re-evidence-discipline/SKILL.md`. [Target intention]
- **Guidelines:** none supplied; generic guardrails G-1 to G-5 used and all tagged ASSUMPTION (`modernization/target/guardrails.md`). [ASSUMPTION]

E1 inputs consumed: `specify/functional-requirements.md` (12 features, 31 entry points), `specify/scope-decision.md` (scope full), `scan/nfr-baseline.md` and `scan/compliance-map.md` (locked), `scan/cve-sast-secrets-report.md`, `analyse/code-graph.md`, `analyse/context-map.md`, `document/c4-as-is/03-containers.md`, `04-components.md`, `05-tech-stack.md`, `06-security.md`, `09-cross-cutting.md`, `document/test-baseline/regression-baseline.md` (locked, 49 tests, 49 pass), `gates/architecture-gate.md` (signed off by a person), and `target/module-scores-raw.md` (12 modules). [Confirmed fact]

User preferences (full copy in `modernization/target/user-preferences.md`):

| ID | Constraint | Tag |
|---|---|---|
| UP-01 | Java 21 and the current Java ecosystem | [Target intention] |
| UP-02 | React user interface | [Target intention] |
| UP-03 | In-memory mock data; no database | [Target intention] |
| UP-04 | MCP server stays Node and TypeScript; 3 tools, 2 resources, 1 prompt keep contracts | [Target intention] |
| UP-05 | 1:1 function and REST contract (paths, status codes, `ApiError` body) | [Target intention] |
| UP-06 | No hosting fixed; containerisable and host-neutral | [ASSUMPTION] |
| UP-07 to UP-09 | TypeScript vs JavaScript, versions, system shape: decided by ADR-004, ADR-002/004/005, ADR-001 | [Target intention] |

Out of scope (inherited): job completion or cancellation, technician create or edit, skill enforcement when booking, region-based assignment (`modernization/specify/functional-requirements.md`, "Not catalogued"). [Confirmed fact] Persistence is out of scope (UP-03). [Target intention]

## 3. Target Context and Boundaries

Actors and externals (unchanged from the legacy):

| Element | Role | Tag |
|---|---|---|
| Dispatcher (browser user) | opens the single workspace page (F-12) | [Confirmed fact] `frontend/src/app/app.component.html:1-6` |
| MCP host (AI assistant) | calls the MCP server over stdio | [Confirmed fact] `dispatcher-mcp/src/index.ts:166` |
| External callers of the REST API | any HTTP client; no authentication in the legacy | [Confirmed fact] `modernization/document/c4-as-is/06-security.md`, "Authentication and authorisation as implemented" |

Boundary decisions:

- [Confirmed fact] Both clients reach the backend only through HTTP: `frontend/src/app/services` to controllers 8 edges, `dispatcher-mcp/src/index.ts` to controllers 10 edges (`modernization/analyse/code-graph.md`, "Modules and coupling"). The weakest coupling is therefore the process boundary between the three containers, and it is kept as it is. [Target intention]
- [Confirmed fact] Inside the backend the strongest coupling is `service` to `model` 79, `service` to `data` 72, and both services inject the same `MockDataStore` and synchronise on it (`modernization/analyse/context-map.md`, "Shared kernel and leaks" 1). The evidence argues against splitting Scheduling from Parts Reservation into separate deployables: a split would break the one lock that makes bookings and holds consistent. [Target intention] (ADR-001)
- [Confirmed fact] The only integration that survives conversion is HTTP/JSON between the clients and `Backend API`, plus MCP over stdio between the host and `Dispatcher MCP Server` (`modernization/document/c4-as-is/03-containers.md`, "Protocols between containers").
- [Target intention] New scope, argued: a health endpoint outside `/api` for container liveness (hosting is host-neutral, UP-06) and image build files. Nothing else crosses the boundary.
- [Target intention] The legacy leak where `ReservationService` reads `Job` straight from the store (`backend/src/main/java/com/serviceforge/service/ReservationService.java:294-296`) is kept behaviourally but routed through one read method that the Scheduling module exposes, to honour G-2. Behaviour is unchanged.

## 4. Target Containers

Canonical names (used verbatim in `c4-target-state.md` and `adr-log.md`): `Backend API`, `Frontend SPA`, `Dispatcher MCP Server`.

| Container | Responsibility | Owned data | Technology and rationale | Build | Lint | Test |
|---|---|---|---|---|---|---|
| `Backend API` | all 14 HTTP endpoints, scheduling rules, parts holds, idempotency, error contract, CORS | `MockDataStore` (technicians, jobs, inventory snapshot, idempotency ledgers); in memory only | [Target intention] Java 21 (UP-01), Spring Boot current 3.x line (web, validation), Maven with the existing wrapper. Rationale: legacy is Spring Boot, same programming model keeps 1:1 parity. Exact versions [ASSUMPTION] (UP-08), pinned at build | `backend/mvnw -q -B clean verify` | `backend/mvnw -q -B spotless:check` | `backend/mvnw -q -B test` |
| `Frontend SPA` | the one workspace page: technician calendar, booking form, parts screen, stock, hold, confirm, release | none (component state only) | [Target intention] React with TypeScript, built with Vite, tested with Vitest and Testing Library, ESLint. Rationale: UP-02; TypeScript because the legacy frontend is TypeScript and mirrors backend models (`frontend/src/app/models/job.model.ts:3-11`), UP-07 [ASSUMPTION] | `npm --prefix frontend ci && npm --prefix frontend run build` | `npm --prefix frontend run lint` | `npm --prefix frontend test` |
| `Dispatcher MCP Server` | 3 tools, 2 resources, 1 prompt over stdio; thin REST client | none | [Target intention] Node 22 LTS and TypeScript, `@modelcontextprotocol/sdk`, `zod` upgraded to a version that clears the advisory. Rationale: UP-04. Node line [ASSUMPTION] (A-1); engines stay `>=20` (`dispatcher-mcp/package.json:18-20`) | `npm --prefix dispatcher-mcp ci && npm --prefix dispatcher-mcp run build` | `npm --prefix dispatcher-mcp run lint` | `npm --prefix dispatcher-mcp test` |

[Confirmed fact] The legacy had no lint step in any container and no `test` script in the two npm projects (`frontend/package.json:4-7`, `dispatcher-mcp/package.json:6-9`; `modernization/document/c4-as-is/04-components.md`, "Build, lint and test commands that exist"). The locked baseline ran the legacy suites directly: `backend/mvnw -q -B test`, `node --test dispatcher-mcp/test/feature-4.test.mjs` and `node --test frontend/test/feature-2-screen.test.cjs` (`modernization/document/test-baseline/regression-baseline.md`, section headings). The `lint` and `test` scripts and the Spotless plugin above are therefore [Target intention] additions that the build stage must create; the `Dispatcher MCP Server` and `Frontend SPA` `test` scripts must run the ported equivalents of those legacy suites, so the 49 baseline behaviours stay checkable.

### Production static serving of `Frontend SPA`

[Confirmed fact] The legacy defines only `start` (`ng serve`) and `build` (`ng build`) scripts and no production serving design (`frontend/package.json:4-7`; `modernization/document/c4-as-is/03-containers.md`, Open questions).

[Target intention] New scope (ADR-012): the build command in the table above emits a static bundle (Vite default output directory `frontend/dist` [ASSUMPTION], A-10). The `Frontend SPA` image is a multi-stage build: stage one runs `npm --prefix frontend ci && npm --prefix frontend run build`; stage two copies the bundle into a static web server image that serves it on a fixed port with fallback to `index.html`, so the one page loads on a direct visit. The server holds no state and no secret and does not proxy `/api`: the browser calls `Backend API` directly, the origin allowed by `CorsConfig` is set to the URL the bundle is served from (ADR-011), and the API base is the build-time variable of §5 Configuration. Local development uses `npm --prefix frontend start` (Vite dev server pinned to port 4200, C-3). The static server product and the port are [ASSUMPTION] (A-10); the host stays neutral (UP-06).

### Components (canonical names)

`Backend API`:

| Component | Responsibility | Legacy counterpart |
|---|---|---|
| `JobController` | `/api/jobs` endpoints (4) | `JobController` |
| `TechnicianController` | `/api/technicians` endpoints (3) | `TechnicianController` |
| `ReservationController` | `/api/parts`, `/api/reservations`, `/api/jobs/{jobId}/reservations` endpoints (7) | `ReservationController` |
| `TechnicianAvailabilityService` | Scheduling module: reads, 45-minute conflict rule, atomic booking | `TechnicianAvailabilityService` |
| `ReservationService` | Parts Reservation module: catalogue, single and batch holds, confirm, release, lazy expiry, idempotency | `ReservationService` |
| `ReservationCritic` | local confirmation check | `ReservationCritic` |
| `MockDataStore` | in-memory state, seed, one store lock, immutable inventory snapshot | `MockDataStore` |
| `ApiErrorAdvice` | one place that maps exceptions to `ApiError` bodies with the legacy statuses | none (replaces split handling) |
| `CorsConfig` | CORS for `/api/**`, origin read from `serviceforge.cors.allowed-origin` | `ServiceForgeApplication` CORS bean |
| `RequestLogFilter` | structured request log with correlation id, no payload fields | none |

`Frontend SPA`: `AppShell`, `TechnicianCalendar`, `PartsReservation`, `TechnicianApiClient`, `ReservationApiClient`.

`Dispatcher MCP Server`: `McpRegistrations`, `BackendClient`, `BackendError`.

## 5. Cross-Cutting Concerns

### Inherited security findings (every row of `modernization/scan/cve-sast-secrets-report.md`)

| Finding | Decision | Tag | ADR |
|---|---|---|---|
| Dependency CVEs, 67 total: 4 critical (`cross-spawn`, `piscina`, `tar`, `websocket-driver`), 20 high, 38 moderate, 5 low, all frontend except one | The Angular build and dev-server tree that carries 66 of them is removed with the framework. The React toolchain is not assumed clean: `npm audit --audit-level=high` becomes a failing CI gate for `Frontend SPA` and `Dispatcher MCP Server`. No known critical or high advisory is accepted | [Target intention] | ADR-010 |
| High `zod` advisory, `dispatcher-mcp/package.json:12` (direct) | Upgrade `zod` to a release that `npm audit` clears while keeping the tool schemas identical; if the SDK peer range blocks it, escalate to a person rather than accept the advisory | [Target intention] | ADR-010 |
| Maven CVEs not scanned | Add OWASP Dependency-Check to `backend/mvnw verify` as a failing gate at CVSS 7 or above; the baseline for Maven is unknown, so first-run results are recorded, not assumed clean | [Target intention]; the scan gap is [Confirmed fact] (`modernization/scan/cve-sast-secrets-report.md`, Not Scanned) | ADR-010 |
| SAST 0 and secrets 0 (regex fallback only) | Not treated as proof. Add a real SAST step (CodeQL or equivalent) and a secrets scanner in CI | [Target intention] | ADR-010 |
| PII pattern, 19 findings on `customerName` | Handled per flow in §7 (PII-01 to PII-04) | [Confirmed fact] for the finding | ADR-011 |
| No authentication, caller-claimed identity, release allowed to owner, `dispatcher`, `admin` (`backend/src/main/java/com/serviceforge/service/ReservationService.java:33-35`, `:220-222`) | Kept 1:1 under UP-05. Surfaced as an open risk for a person (conflict C-1). No authentication is invented | [Confirmed fact] for the legacy; [Target intention] for keeping it | ADR-007 |
| Plain HTTP, no TLS config, no CSRF, rate limiting or security headers (`modernization/document/c4-as-is/06-security.md`) | TLS terminates at the host or ingress (host-neutral, UP-06) [ASSUMPTION]; add standard security response headers in `Backend API` (additive, no body change). Rate limiting and CSRF: NEEDS-EVIDENCE for any target (NFR-14), not added | [Target intention] | ADR-010 |
| CORS property defined but unread; literal origin in code (`backend/src/main/resources/application.properties:5`, `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:22`) | `CorsConfig` reads the property; default stays `http://localhost:4200`; dev server pinned to port 4200 | [Target intention] | ADR-011 |
| MCP human gate is text only, not enforced (`dispatcher-mcp/src/index.ts:82`) | Kept as is; enforcement belongs to the MCP host (UP-04). Recorded as a risk | [Confirmed fact]; [Target intention] | ADR-005 |

### Other cross-cutting

- **Error handling.** [Confirmed fact] The body is `ApiError { message }` with 400, 403, 404, 409; handling is split between inline catches in `JobController` and two `@ExceptionHandler`s in `ReservationController` (`modernization/document/c4-as-is/09-cross-cutting.md`, "Error handling"). [Target intention] `ApiErrorAdvice` centralises the mapping and reproduces each legacy status and message. [Confirmed fact] The status and body of a failed Bean Validation on `POST /api/jobs` is NEEDS-EVIDENCE in the catalogue (`modernization/specify/functional-requirements.md`, AC-2.9), and the locked baseline test 29 pins only status 400 with an empty body (`modernization/document/test-baseline/regression-baseline.md`, test 29). [Target intention] The parity harness records the legacy actual response and the target must match it (ADR-008, ADR-009). The catch order that keeps `InvalidBookingException` apart from `IllegalArgumentException` (`backend/src/main/java/com/serviceforge/controller/JobController.java:72-75`) matters because the first extends the second (`backend/src/main/java/com/serviceforge/service/InvalidBookingException.java:3`); in the target they become two distinct exception types with no inheritance, mapped in `ApiErrorAdvice`.
- **Observability.** [Confirmed fact] No logger, metric, health or audit exists (NFR-15). [Target intention] SLF4J structured logs with a correlation id, a health endpoint outside `/api`, no request or response body logged (G-3, G-4). No metric or audit target exists: NEEDS-EVIDENCE.
- **Configuration.** [Confirmed fact] Two properties, one environment variable, two hard-coded URLs (`modernization/document/c4-as-is/09-cross-cutting.md`, "Configuration"). [Target intention] Backend settings via Spring properties overridable by environment; `Frontend SPA` reads the API base from a build-time variable defaulting to `http://localhost:8080/api`; MCP keeps `SERVICEFORGE_BASE_URL` with default `http://localhost:8080`. The 15-minute hold and 45-minute buffer remain code constants with the legacy values (NFR-01, NFR-02).
- **Concurrency.** [Confirmed fact] In-process monitors (NFR-08). [Target intention] One `ReentrantLock` owned by `MockDataStore` guards booking and every inventory operation, with the immutable snapshot kept (ADR-003).
- **Versioning.** [Target intention] Semantic version per container; `/api` has no version prefix and does not change (UP-05); a breaking contract change needs a superseding ADR (ADR-013).
- **Time.** [Target intention] A `Clock` is injected into `ReservationService` and `TechnicianAvailabilityService` so expiry and buffer rules are testable without sleeping; behaviour is unchanged.

## 6. NFR Budgets

Allocated per component. [Confirmed fact] baseline values are copied from `modernization/scan/nfr-baseline.md` with their markers. No latency, throughput or availability number is written that the baseline does not hold.

| ID | Component (owner) | Baseline | Target budget | Tag |
|---|---|---|---|---|
| NFR-01 | `ReservationService` | Part hold duration 15 minutes (`backend/src/main/java/com/serviceforge/service/ReservationService.java:32`) | Unchanged: 15 minutes | [Target intention] |
| NFR-02 | `TechnicianAvailabilityService` | Travel buffer 45 minutes (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:29`) | Unchanged: 45 minutes, half-open intervals as in AC-2.11 | [Target intention] |
| NFR-03 | `BackendClient` | MCP-to-backend timeout 5000 ms; redirects rejected (`dispatcher-mcp/src/backend.ts:53`, `:61`) | Unchanged: 5000 ms, redirects rejected | [Target intention] |
| NFR-04 | `McpRegistrations` | Dispatch brief under 2048 bytes UTF-8 (`dispatcher-mcp/src/index.ts:128`) | Unchanged | [Target intention] |
| NFR-05 | `McpRegistrations` | Parts catalogue resource first 100 parts with `truncated` flag (`dispatcher-mcp/src/index.ts:100`) | Unchanged | [Target intention] |
| NFR-06 | `Backend API` | Port 8080 (`backend/src/main/resources/application.properties:2`) | Default 8080, overridable by `server.port` | [Target intention] |
| NFR-07 | `McpRegistrations` | Reserve quantity upper bound 2147483647 (`dispatcher-mcp/src/index.ts:22`) | Unchanged | [Target intention] |
| NFR-08 | `MockDataStore` | In-process `synchronized`, single JVM (`backend/src/main/java/com/serviceforge/service/ReservationService.java:45`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:94`) | Same guarantee through one `ReentrantLock`; exactly one `Backend API` instance. Horizontal scale is foreclosed until an ADR moves state out of process | [Target intention] |
| NFR-09 | `ReservationService`, `ReservationController` | Same `requestId` with identical content returns the original (200 vs 201); different content 409 (`backend/src/main/java/com/serviceforge/service/ReservationService.java:84-92`) | Unchanged, proved by the baseline tests 5, 6, 7, 9 | [Target intention] |
| NFR-10 | `Backend API` | NEEDS-EVIDENCE: no response-time target | Relative budget, marker kept: NEEDS-EVIDENCE; no slower than the legacy measurement taken by the parity harness on the same machine. Measure first | [Target intention] |
| NFR-11 | `Backend API` | NEEDS-EVIDENCE: no availability target | NEEDS-EVIDENCE: none set; liveness endpoint only reports state, no uptime promise | [Target intention] |
| NFR-12 | `Backend API` | NEEDS-EVIDENCE: no throughput or concurrent-user target | NEEDS-EVIDENCE: no worse than the legacy under the same harness load; measure first. Serialised access under one lock is kept | [Target intention] |
| NFR-13 | `MockDataStore` | NEEDS-EVIDENCE: no RPO or RTO; state lost on restart | NEEDS-EVIDENCE: unchanged legacy behaviour (UP-03), reseeded at startup; no recovery target invented | [Target intention] |
| NFR-14 | `Backend API`, `Dispatcher MCP Server` | NEEDS-EVIDENCE: no authentication, authorisation strength or rate-limit target | NEEDS-EVIDENCE: no weaker than the legacy; stronger identity is a person's decision (ADR-007) | [Target intention] |
| NFR-15 | `RequestLogFilter`, all containers | NEEDS-EVIDENCE: no logging, metrics or audit requirement | NEEDS-EVIDENCE: no numeric target; logging added as new scope with no PII, measure first | [Target intention] |
| NFR-16 | all containers | NEEDS-EVIDENCE: no coverage target | NEEDS-EVIDENCE: not below the legacy file-reference ratio in `modernization/analyse/coverage-map-raw.md`; the 49 baseline tests must pass first | [Target intention] |

## 7. Compliance and Data

[Confirmed fact] Regulated data not found: no email, phone, address, government id, card, health or financial fields (`modernization/scan/compliance-map.md`, "Regulated data not found"). The applicable regulation is NEEDS-EVIDENCE. [ASSUMPTION] Residency: the system persists nothing, so residency is the region of the host process memory and, for flows that reach the MCP host, the region of that host and its model provider, which this design does not control. No residency rule is invented.

Isolation applies at process level: data lives only in the `MockDataStore` of one `Backend API` instance; no shared database, file or queue exists (`modernization/analyse/code-graph.md`, "Terminal Boundaries"). [Target intention] Per-tenant isolation is not applicable: the legacy has no tenant concept (Not found in source code; searched `tenant` in `backend/src/main`, `frontend/src`, `dispatcher-mcp/src`).

| Flow | Captured | Stored | Transmitted | Isolation design | Proving test (owned by E2 S3) |
|---|---|---|---|---|---|
| PII-01 customer name | `TechnicianCalendar` booking input to `POST /api/jobs`, `@NotBlank` kept (`modernization/scan/compliance-map.md`, PII-01) | `MockDataStore` only, in memory | `201` body and `GET /api/jobs` over HTTP/JSON; TLS terminates at the host [ASSUMPTION] | Isolation by process memory: no logging of the field (`RequestLogFilter` logs method, path, status, correlation id only), no persistence, not forwarded by `Dispatcher MCP Server` because its job schema has no `customerName` (`dispatcher-mcp/src/backend.ts:6-9`) | PII-01 log-capture test: book a job, assert no log line contains the name; contract test: booking and read return the field exactly as the legacy |
| PII-02 customer name via MCP | Not captured by MCP | Not stored by MCP | Dropped by an allow-list schema; the legacy relies on zod default key stripping and says not verified at runtime: NEEDS-EVIDENCE | Isolation by allow-list: the MCP job schema declares only the fields it forwards and a test fails if `customerName` appears in any tool or resource output | PII-02 MCP output test against a backend stub that returns `customerName` |
| PII-03 technician name | Seed data only in `MockDataStore`; no capture endpoint | `MockDataStore` only | `GET /api/technicians` and MCP `get_technician_availability` and `dispatch-brief` (kept, UP-04) | Isolation by process memory and read-only exposure: no write path exists; field reaches the MCP host by design and is flagged as an exposure to the host | PII-03 test: technician endpoints are GET only; MCP outputs carry `name` and nothing more of the technician than the legacy |
| PII-04 reservation user and owner | `user` in `POST /api/reservations`, release body (free text) | `Reservation.owner` in the inventory snapshot, memory only | reservation JSON `owner`; MCP tool output (`dispatcher-mcp/src/index.ts:24`, `:88`) | Isolation by process memory; value is caller-claimed and never logged; release authorisation uses the same legacy rule (owner, `dispatcher`, `admin`) | PII-04 tests: 403 for a stranger, 200 for owner and the two role names; log-capture test shows no `owner` value |

## 8. Conflicts and Open Assumptions

### Surfaced conflicts

| ID | Conflict | Case | Resolution |
|---|---|---|---|
| C-1 | UP-05 (1:1, no authentication) against the generic secrets/security guardrail | guardrail is a soft default, preference prevails | identity stays as the legacy; risk recorded; a person decides (ADR-007) |
| C-2 | UP-05 against the generic observability guardrail | soft default | additive logging and health only, nothing under `/api` changes (ADR-011) |
| C-3 | React dev server default port against the CORS literal `http://localhost:4200` | compatible | pin the dev port to 4200 and make the origin configurable (ADR-011) |
| C-4 | Java 21 against `synchronized` monitors | technical | `ReentrantLock` (ADR-003) |
| C-5 | UP-07 "React JS" against the TypeScript legacy | open item | TypeScript chosen; the owner confirms at the gate |
| C-6 | MCP contracts frozen against the `zod` advisory | not a true conflict | upgrade inside the same schemas (ADR-010) |
| C-7 | UP-03 against NFR-13 | consistent | keep; no recovery target |
| C-8 | UP-05 against AC-2.9: E1 records the legacy status and body for a failed field check as NEEDS-EVIDENCE; baseline test 29 pins only 400 with an empty body | gap | the parity harness measures the legacy and the target copies it (ADR-008, ADR-009) |

No guideline-versus-baseline conflict exists because no guideline was supplied.

### Open assumptions

| ID | ASSUMPTION | Needed from |
|---|---|---|
| A-1 | All library and tool versions except Java 21 (Spring Boot 3.x line, React, Vite, Vitest, Node 22, zod release, Maven plugins) cannot be verified offline and are named by line only | build stage, with a resolver |
| A-2 | TypeScript, not plain JavaScript (UP-07) | owner |
| A-3 | Hosting is host-neutral; TLS terminates outside the application (UP-06) | owner |
| A-4 | Residency and the governing privacy regulation are unknown | owner or compliance |
| A-5 | Authentication is not added; whether to add it is outside UP-05 | owner |
| A-6 | The repository layout stays `backend/`, `frontend/`, `dispatcher-mcp/` in the target repository | owner |
| A-7 | Generic guardrails G-1 to G-5 stand in for missing guidelines | owner |
| A-8 | The health endpoint and security headers are acceptable new scope | owner |
| A-9 | The `lint` and `test` scripts, Spotless, OWASP Dependency-Check and the CI gates do not exist in the legacy and are created by the build stage; their exact configuration is not designed here | build stage |
| A-10 | `Frontend SPA` production serving: the Vite `frontend/dist` output directory, the static web server product in the image and its port are not fixed by any input; the design fixes only the shape (build stage, then static server with `index.html` fallback, no `/api` proxy) | build stage, with the owner's hosting choice |

### Own score estimate (five dimensions)

requirement-coverage 85 of 100, constraint-realism 78, internal-consistency 84, traceability 82, clarity 85. Weakest section: §4 and §5 command and tooling claims, because the lint, test, Spotless and Dependency-Check tooling is new and no legacy line proves it, and the version lines (A-1) are unverified. I had no shell, so `node scripts/re/e2-checks.mjs architecture` was not run by me; the runner runs it.

## 9. Traceability and Classification

### Feature coverage

| Feature | Target container and component | Tag |
|---|---|---|
| F-1 View technicians and their schedules | `Frontend SPA` (`TechnicianCalendar`, `TechnicianApiClient`); `Backend API` (`TechnicianController`, `TechnicianAvailabilityService`) | [Target intention] |
| F-2 Book a job for a technician | `Frontend SPA` (`TechnicianCalendar`); `Backend API` (`JobController`, `TechnicianAvailabilityService`, `MockDataStore`) | [Target intention] |
| F-3 Review scheduled jobs and technician conflicts | `Backend API` (`JobController`, `TechnicianAvailabilityService`) | [Target intention] |
| F-4 Check part stock | `Frontend SPA` (`PartsReservation`, `ReservationApiClient`); `Backend API` (`ReservationController`, `ReservationService`) | [Target intention] |
| F-5 Hold parts for a job | `Frontend SPA` (`PartsReservation`); `Backend API` (`ReservationController`, `ReservationService`, `MockDataStore`) | [Target intention] |
| F-6 Confirm or release a part hold | `Frontend SPA` (`PartsReservation`); `Backend API` (`ReservationController`, `ReservationService`, `ReservationCritic`) | [Target intention] |
| F-7 Match technicians to a job through the dispatcher assistant | `Dispatcher MCP Server` (`McpRegistrations`, `BackendClient`) | [Target intention] |
| F-8 Check stock and request a hold through the dispatcher assistant | `Dispatcher MCP Server` (`McpRegistrations`, `BackendClient`) | [Target intention] |
| F-9 Prepare a dispatch through the dispatcher assistant | `Dispatcher MCP Server` (`McpRegistrations`) | [Target intention] |
| F-10 Connect the dispatcher assistant to the live system | `Dispatcher MCP Server` (`BackendClient`, `BackendError`) | [Target intention] |
| F-11 Start with demo data and allow the browser page to call the system | `Backend API` (`MockDataStore` seed, `CorsConfig`) | [Target intention] |
| F-12 Open the dispatcher workspace page | `Frontend SPA` (`AppShell`) | [Target intention] |

All 12 features and all 31 entry points of `modernization/specify/functional-requirements.md` land on a container; none is dropped (scope full).

### Claim counts by classification

The count below was taken with Grep in count mode on this file, before this subsection was last edited. Grep counts lines that carry a tag, not individual tags, so a line with two tags counts once under each tag. The legend line near the top (line 3) carries all three tags and is included in each figure.

| Classification | Lines carrying the tag |
|---|---|
| Confirmed fact | 23 |
| Target intention | 65 |
| ASSUMPTION | 11 |

The tally lines of this subsection spell the classes without brackets, so they add nothing to the figures. The tool-verified check `node scripts/re/e2-checks.mjs architecture` is run by the runner afterwards and remains the count of record. Other exact figures: 12 features and 31 entry points covered (table above), 10 assumption rows A-1 to A-10 and 8 conflicts C-1 to C-8 in §8, 16 NFR ids NFR-01 to NFR-16 in §6 and 4 PII flows PII-01 to PII-04 in §7.
