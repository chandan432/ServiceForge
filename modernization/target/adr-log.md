# ADR log

Append-only. All records are `Proposed`; a person accepts at the gate and the runner records it. Names in `Affects` are copied from `target-architecture.md` §4. Classification of every record: Target intention. Each record carries the seven fields of the `e2-adr-writing` skill: Status, Affects, Context, Decision, Alternatives considered, Consequences, Classification.

## ADR-001: Keep one Backend API deployable with Scheduling and Parts Reservation as internal modules

- Status: Proposed
- Affects: Backend API, TechnicianAvailabilityService, ReservationService, MockDataStore
- Context:
  - Both services inject the same `MockDataStore` and synchronise on the same instance (`modernization/analyse/context-map.md`, "Shared kernel and leaks" 1; `backend/src/main/java/com/serviceforge/service/ReservationService.java:45`, `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:94`).
  - Reservation reads job status from the same store (`backend/src/main/java/com/serviceforge/service/ReservationService.java:294-296`).
  - Heaviest module edges are service to model 79 and service to data 72 (`modernization/analyse/code-graph.md`, "Modules and coupling").
  - UP-09 leaves the system shape open; scope is full (`modernization/specify/scope-decision.md`).
- Decision: The target keeps one `Backend API` deployable that holds Scheduling and Parts Reservation as two modules over one `MockDataStore`.
- Alternatives considered: Two backend services, one per context. Rejected: they would need a network read for job status and would split the lock that makes `AC-2.12` and `AC-5.11` atomic, with no measured load that justifies it (NFR-12 is NEEDS-EVIDENCE).
- Consequences: Benefits are unchanged consistency and one deployment. It forecloses independent scaling and independent release of the two contexts, and keeps the legacy store coupling; the Scheduling-facing read method (G-2) is the seam a later split would use.
- Classification: Target intention, tracing to E1 context map, UP-05, UP-09, guardrails G-1 and G-2.

## ADR-002: Build the Backend API on Java 21 with the current Spring Boot 3.x line and Maven

- Status: Proposed
- Affects: Backend API
- Context:
  - UP-01 fixes Java 21 and "latest Java technologies".
  - The legacy is Spring Boot 3.2.5 on Java 17 with Maven and a wrapper (`backend/pom.xml:7-12`, `backend/pom.xml:21`, `backend/.mvn/wrapper/maven-wrapper.properties:1-19`).
  - Resolved versions cannot be checked offline (`modernization/document/c4-as-is/05-tech-stack.md`, Open questions); any version beyond Java 21 is an ASSUMPTION.
- Decision: The team builds `Backend API` on Java 21 with the newest Spring Boot 3.x line that supports it, using Maven and the existing wrapper, and pins exact versions at build time.
- Alternatives considered: A newer Spring Boot major generation or Quarkus. [ASSUMPTION] Whether a newer Spring Boot major generation exists or fits Java 21 cannot be verified offline (A-1), so no version number is claimed for it. Rejected either way: a different framework or a major generation change adds migration risk to a 1:1 parity mandate (UP-05) and nothing in E1 asks for it.
- Consequences: Same programming model, so the 49 baseline tests port directly. It forecloses framework-level changes in this rebuild, and the exact version line stays unverified until a resolver runs (A-1).
- Classification: Target intention, tracing to UP-01, UP-05, UP-08.

## ADR-003: Preserve atomicity with one ReentrantLock in the MockDataStore and the immutable inventory snapshot

- Status: Proposed
- Affects: MockDataStore, ReservationService, TechnicianAvailabilityService
- Context:
  - Booking runs the conflict check and insert as one step under `synchronized (dataStore)` (`backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:94-109`); every inventory operation runs under `synchronized (store)` (`backend/src/main/java/com/serviceforge/service/ReservationService.java:45`).
  - Inventory is an immutable snapshot replaced whole (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:38-47`, `:56-58`).
  - Baseline tests 10 and 40 prove one winner for the last unit and one job from 16 concurrent bookings (`modernization/document/test-baseline/regression-baseline.md`).
  - Java 21 virtual threads pin on `synchronized` blocks (general platform behaviour, ASSUMPTION for this stack until measured).
- Decision: `MockDataStore` owns one `ReentrantLock` that every booking and inventory operation takes, and the immutable snapshot is kept.
- Alternatives considered: Keep `synchronized`. Rejected: it would pin virtual threads on Java 21 if they are enabled. Per-resource fine-grained locks. Rejected: reservation reads jobs, so two locks risk deadlock and break the single consistency boundary.
- Consequences: Same guarantees and NFR-08 semantics, safe under virtual threads. It forecloses horizontal scale (one instance only) and keeps all operations serialised, so NFR-12 stays unknowable until measured.
- Classification: Target intention, tracing to NFR-08, NFR-09, UP-01, UP-05.

## ADR-004: Build the Frontend SPA with React, TypeScript and Vite and reproduce the screens exactly

- Status: Proposed
- Affects: Frontend SPA, AppShell, TechnicianCalendar, PartsReservation, TechnicianApiClient, ReservationApiClient
- Context:
  - UP-02 fixes React; UP-07 leaves TypeScript versus JavaScript open; the owner wrote "React JS".
  - The legacy is TypeScript and mirrors backend models in typed files (`frontend/src/app/models/job.model.ts:3-11`, `frontend/src/app/models/reservation.model.ts:3-20`).
  - Screen text, fields and messages are fixed by AC-1.4 to AC-1.6, AC-2.2 to AC-2.6, AC-4.3, AC-5.8 to AC-5.10, AC-6.3, AC-6.4, AC-12.3.
  - The legacy frontend has no lint or test script (`frontend/package.json:4-7`; `modernization/document/c4-as-is/04-components.md`, "Build, lint and test commands that exist").
- Decision: The team builds `Frontend SPA` in React with TypeScript on Vite, one component per legacy screen area, HTTP isolated in two client modules and no business logic in components.
- Alternatives considered: Plain JavaScript. Rejected: the typed models are the contract mirror and the loss would remove compile-time drift detection. Next.js. Rejected: no server rendering is in the legacy and none is requested.
- Consequences: Typed contract mirrors survive and the AC wording can be asserted by tests. It forecloses a JavaScript-only codebase if the owner meant that literally (C-5), and the lint and test scripts are new tooling to create.
- Classification: Target intention, tracing to UP-02, UP-05, UP-07, `AGENTS.md` frontend convention (HTTP in services, no logic in components).

## ADR-005: Keep the Dispatcher MCP Server as a Node and TypeScript stdio adapter with frozen tool contracts

- Status: Proposed
- Affects: Dispatcher MCP Server, McpRegistrations, BackendClient, BackendError
- Context:
  - UP-04 fixes Node and TypeScript and the contracts of 3 tools, 2 resources and 1 prompt.
  - The server is two files, registrations and a REST client, with no persisted data (`modernization/document/c4-as-is/04-components.md`, "Dispatcher MCP Server components").
  - The human-approval rule is text in a tool description, not enforced by the server (`dispatcher-mcp/src/index.ts:82`).
  - It depends only on the REST contract, which UP-05 freezes.
- Decision: `Dispatcher MCP Server` stays a stdio server over the unchanged REST API, with tool names, schemas, annotations, error codes, the 5000 ms timeout and the size bounds unchanged.
- Alternatives considered: Embed MCP in `Backend API` as a Java MCP endpoint. Rejected: it breaks UP-04 and puts the AI-facing surface in the process that owns the data.
- Consequences: The MCP contract can be tested against a stub backend and the legacy server at the same time. It forecloses enforcing the human gate inside the server; that stays the MCP host's duty and is a recorded risk.
- Classification: Target intention, tracing to UP-04, UP-05, NFR-03 to NFR-05, NFR-07.

## ADR-006: Keep MockDataStore in memory with no database

- Status: Proposed
- Affects: MockDataStore, Backend API
- Context:
  - UP-03 requires in-memory data; the repository rule requires a recorded decision before any database (`AGENTS.md` coding conventions).
  - There is no persistence dependency and state is lost on restart (`backend/pom.xml:24-38`, `backend/src/main/java/com/serviceforge/data/MockDataStore.java:22-25`).
  - NFR-13 has no RPO or RTO target.
  - Seed data is fixed (AC-4.8, AC-11.1, AC-11.2) and job ids restart at 1.
- Decision: `MockDataStore` remains an in-memory object that seeds the same demo data at startup, and no database is introduced.
- Alternatives considered: An embedded database such as H2. Rejected: UP-03 and the repository rule forbid it without a later ADR, and no durability target exists to justify it.
- Consequences: Behaviour and seed stay identical and parity is simple. It forecloses durability, restart recovery and multi-instance operation until a superseding ADR adds persistence as new scope.
- Classification: Target intention, tracing to UP-03, NFR-13, NFR-08.

## ADR-007: Keep caller-claimed identity and the mock release roles; add no authentication

- Status: Proposed
- Affects: Backend API, ReservationService, ReservationController, Dispatcher MCP Server
- Context:
  - There is no authentication layer; `user` is a caller-supplied string and release is allowed to the owner or the names `dispatcher` and `admin` (`backend/src/main/java/com/serviceforge/service/ReservationService.java:33-35`, `:220-222`; `modernization/document/c4-as-is/06-security.md`).
  - AC-6.10 pins the rule and baseline test 14 enforces it.
  - NFR-14 has no target; UP-05 demands the same REST contract.
  - The compliance map notes any API caller can read `customerName` (`modernization/scan/compliance-map.md`, PII-01).
- Decision: The team reproduces caller-claimed identity and the owner, `dispatcher`, `admin` release rule exactly, adds no authentication, and marks the gap as an open risk for a person.
- Alternatives considered: Add OAuth2 resource-server security. Rejected here: it changes the REST contract (new 401 and 403 paths and headers) against UP-05 and no security NFR exists to size it.
- Consequences: Parity is exact and tests are simple. It forecloses claiming the system is secure; PII-01 to PII-04 remain readable by any caller, and adding authentication later needs a superseding ADR and a contract change the owner must approve (conflict C-1).
- Classification: Target intention, tracing to UP-05, NFR-14, E1 security document, guardrail G-3 (generic ASSUMPTION).

## ADR-008: Centralise error mapping in ApiErrorAdvice and keep every legacy status and message

- Status: Proposed
- Affects: ApiErrorAdvice, JobController, ReservationController, TechnicianController, Backend API
- Context:
  - Errors are mapped inline in `JobController` and by two handlers in `ReservationController`; no global advice exists (`backend/src/main/java/com/serviceforge/controller/JobController.java:72-78`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:108-117`; `modernization/document/c4-as-is/09-cross-cutting.md`).
  - Mapping relies on catch order because `InvalidBookingException` extends `IllegalArgumentException` (`backend/src/main/java/com/serviceforge/service/InvalidBookingException.java:3`).
  - The status and body of a failed `@Valid` on `POST /api/jobs` is NEEDS-EVIDENCE in the catalogue (`modernization/specify/functional-requirements.md`, AC-2.9); the locked baseline test 29 pins only status 400 with an empty body (`modernization/document/test-baseline/regression-baseline.md`, test 29).
  - UP-05 fixes `ApiError { message }` with 400, 403, 404, 409.
- Decision: The team adds one `ApiErrorAdvice` that maps typed exceptions to the legacy statuses and `ApiError` bodies, and reproduces whatever status and body the legacy returns for a failed booking validation, as measured by ADR-009.
- Alternatives considered: Keep handling per controller. Rejected: it preserves the catch-order trap and two error styles with one body.
- Consequences: One place to audit and test error parity. It forecloses controller-local custom error shapes, and it commits to copying an unspecified legacy body until the harness measures it.
- Classification: Target intention, tracing to E1 context map leaks 4 and 5, UP-05, AC-2.8, AC-2.9, AC-5.13.

## ADR-009: Prove parity with an equivalence harness over the locked regression baseline and a contract replay

- Status: Proposed
- Affects: Backend API, Frontend SPA, Dispatcher MCP Server
- Context:
  - The regression baseline is locked: 49 tests, 49 pass, 40 backend, 8 dispatcher-mcp, 1 frontend (`modernization/document/test-baseline/regression-baseline.md`).
  - UP-05 requires 1:1 function and contract; AC-2.9 and the PII-02 runtime behaviour are NEEDS-EVIDENCE.
  - The legacy is frozen at tag `legacy-frozen-v1` and can be run for comparison.
  - The frontend has one test file and the MCP server one, neither wired to a script (`modernization/document/c4-as-is/08-cicd.md`).
- Decision: The team proves parity by running the 49 baseline behaviours against the target and by replaying one request set against both the legacy tag and the target, comparing status, body and headers for every `/api` endpoint and every MCP output.
- Alternatives considered: Rely on target unit tests only. Rejected: they would test what the new code does, not what the legacy does, and cannot discover the NEEDS-EVIDENCE behaviours.
- Consequences: Every gap in the E1 text becomes a measured fact before the build ends. It forecloses a build that skips replay, and it needs the legacy runnable for the whole programme; E2 Step 3 owns the scenarios.
- Classification: Target intention, tracing to the locked baseline, UP-05, AC-2.9, NFR-10 and NFR-12 (measure first).

## ADR-010: Handle the inherited security findings with CVE, SAST and secrets gates and a zod upgrade

- Status: Proposed
- Affects: Frontend SPA, Dispatcher MCP Server, Backend API
- Context:
  - 67 npm advisories (4 critical, 20 high, 38 moderate, 5 low), 66 in the Angular toolchain and one high in `zod` (`modernization/scan/cve-sast-secrets-report.md`, Dependency CVEs; `dispatcher-mcp/package.json:12`).
  - Maven CVEs were not scanned; SAST and secrets came from a regex fallback only (`modernization/scan/cve-sast-secrets-report.md`, Not Scanned).
  - No CSRF, rate limiting or security headers exist (`modernization/document/c4-as-is/06-security.md`).
  - NFR-14 has no target.
- Decision: The team fails the build on a high or critical advisory in each container (`npm audit --audit-level=high`, OWASP Dependency-Check for Maven), adds a real SAST and a secrets scan, upgrades `zod` with the tool schemas unchanged, and adds standard security response headers to `Backend API`.
- Alternatives considered: Carry the findings forward as accepted. Rejected: a known critical advisory kept as a neutral decision is not allowed by the skill and no business reason exists.
- Consequences: A new toolchain starts under a gate and may fail on first run, which the plan must budget. It forbids shipping with an unreviewed high advisory; rate limiting and CSRF are deliberately not added (NEEDS-EVIDENCE) and stay open.
- Classification: Target intention, tracing to the E1 scan report, guardrail G-3 (ASSUMPTION), UP-04.

## ADR-011: Add logging, a health endpoint and configurable CORS as additive new scope

- Status: Proposed
- Affects: Backend API, RequestLogFilter, CorsConfig
- Context:
  - No logger exists in backend production code (NFR-15); no health or metrics dependency (`modernization/document/c4-as-is/09-cross-cutting.md`, "Logging and observability").
  - `serviceforge.cors.allowed-origin` is defined but unread; the literal `http://localhost:4200` applies (`backend/src/main/resources/application.properties:5`, `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:22`).
  - PII-01 to PII-04 forbid logging the person fields (`modernization/scan/compliance-map.md`, Logging).
  - Hosting is host-neutral (UP-06, ASSUMPTION), so liveness must be probeable.
- Decision: The team adds `RequestLogFilter` that logs method, path, status and a correlation id and never a body, exposes a health endpoint outside `/api`, and makes `CorsConfig` read the property with the legacy default.
- Alternatives considered: Log request bodies for debugging. Rejected: it writes `customerName` and `owner` to logs. Leave the legacy without any telemetry. Rejected: guardrail G-4 (ASSUMPTION) and container liveness need it.
- Consequences: Operability improves and the CORS setting becomes real. It adds a surface not in the legacy (the health path), which the owner must accept as new scope (A-8), and it forecloses payload-level debugging logs.
- Classification: Target intention, tracing to NFR-15, guardrails G-3 and G-4, UP-05 (additive only).

## ADR-012: Package each container as an image and stay host-neutral

- Status: Proposed
- Affects: Backend API, Frontend SPA, Dispatcher MCP Server
- Context:
  - No Dockerfile, compose file, pipeline or deployment descriptor exists (`modernization/document/c4-as-is/08-cicd.md`).
  - UP-06 fixes no hosting platform (ASSUMPTION).
  - The frontend has only a dev server script (`frontend/package.json:4-7`); production serving is NEEDS-EVIDENCE.
  - The MCP server is a stdio process started by the host, not a network service (`dispatcher-mcp/src/index.ts:166`).
- Decision: The team provides one Dockerfile per container (a static-asset image for `Frontend SPA`) with configuration only through environment variables, and defers any orchestrator, cloud or ingress choice.
- Alternatives considered: Target one named platform such as Kubernetes. Rejected: no hosting was fixed and naming one would be invention.
- Consequences: Any host that runs containers can run the system. It forecloses platform-specific features in this rebuild, and the MCP image is useful only where the MCP host can launch a container.
- Classification: Target intention, tracing to UP-06 (ASSUMPTION), E1 CI/CD document.

## ADR-013: Freeze the REST contract at legacy shape and version containers semantically

- Status: Proposed
- Affects: Backend API, Frontend SPA, Dispatcher MCP Server
- Context:
  - UP-05 fixes paths, status codes and `ApiError` body; the 14 HTTP entry points are listed in the catalog (`modernization/specify/functional-requirements.md`, Capability coverage).
  - The MCP client re-validates payloads against its own copies of the backend shapes and fails with `INVALID_RESPONSE` on difference (`dispatcher-mcp/src/backend.ts:6-28`, `:92-97`).
  - The legacy versions are `serviceforge-backend` 0.1.0 and `serviceforge-dispatcher` 1.0.0 (`backend/pom.xml:14-16`, `dispatcher-mcp/src/index.ts:10`).
  - Job and technician JSON carry fields from getters that no DTO names (`modernization/analyse/context-map.md`, Relationships).
- Decision: The team keeps every `/api` path, method, status and JSON field name identical, adds no version prefix, and gives each container its own semantic version starting from the legacy values.
- Alternatives considered: Introduce `/api/v2`. Rejected: UP-05 demands the same contract and the MCP client would break without a gain.
- Consequences: Clients and the MCP adapter need no coordination. It forecloses cleaning up quirks such as the job JSON fields derived from getters, and any contract change needs a superseding ADR.
- Classification: Target intention, tracing to UP-05, guardrail G-5 (ASSUMPTION).
