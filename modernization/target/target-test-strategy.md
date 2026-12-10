# Target test strategy

Status: draft (agent-written; single pass). Classification: statements about the legacy are [Confirmed fact] with a citation; the strategy itself is [Target intention]; gaps are marked ASSUMPTION or NEEDS-EVIDENCE. Scenario ids (`TA-`, `BJ-`, `PS-`, `RP-`, `CR-`, `MM-`, `SH-`, `DP-`, `BC-`, `DD-`, `WP-`, `EC-`, `PC-`, `DG-`) are in `modernization/target/behavioral-test-scenarios/`. "Baseline #n" is a row of the locked `modernization/document/test-baseline/regression-baseline.md` (49 tests, 49 pass: 40 backend, 8 dispatcher-mcp, 1 frontend).

## Equivalence harness

The only mechanism that answers "does the converted system still do what the legacy one did" (ADR-009, task T-01, run again as T-25).

1. **Two systems, one input.** The legacy runs from git tag `legacy-frozen-v1`, checked out into a throw-away worktree and started with `backend/mvnw -q -B spring-boot:run` on its default port 8080 (NFR-06). The target runs from the build output on a second port set by `server.port` (the port number is a harness setting, not a requirement; ASSUMPTION). The harness restarts a system between request sets so each starts from the seed (state is in memory only, ADR-006). The legacy is never edited.
2. **Request set.** One ordered, replayable request file per capability, generated from the scenario files: every row of `behavioral-test-scenarios/*.md` that names an HTTP call becomes one or more requests (14 endpoints, `modernization/specify/functional-requirements.md`, Capability coverage), including the failures (400, 403, 404, 409) and the unspecified ones: a failed `@Valid` on `POST /api/jobs` (AC-2.9, BJ-06), a `POST` to `/api/technicians` (AC-1.7, TA-04), the CORS preflight headers (AC-11.7, DD-04), and a blank-segment SKU route (PS-02).
3. **What is compared.** For each request: status code, canonical JSON body (keys sorted, whitespace removed) and the response headers on an allow-list (`content-type`, `access-control-*`, `location` if any). Headers that vary by design (`date`, `content-length`, the new security headers of ADR-010, the correlation id header of ADR-011) are excluded and their exclusion is listed in the report.
4. **Normalisation of the nondeterministic.** Reservation `id` (random UUID, `ReservationService.java:101`) is replaced by a placeholder keyed by request order; `createdAt` and `expiresAt` are compared as `expiresAt - createdAt == PT15M`; seed job dates are compared relative to "today" (`MockDataStore.java:72-80`). Nothing else is masked; a masked field is listed in the report.
5. **Time without waiting.** Expiry cases (CR-06, CR-07, RP-05 expiry replay, PS-03) run against the target with the injected `Clock`; against the legacy they run through the baseline's own approach (baseline #15, #16 use the legacy's time seam). Where the legacy cannot be driven, the comparison for that case is the baseline test itself, run on both.
6. **MCP.** The ported eight MCP tests (baseline #41 to #48) and the `dispatcher-*` scenarios run twice: once against a stub backend (shape and error cases), once against each real backend (the `B3_LIVE_BACKEND_URL` live test is declared with `skip` in the legacy and is not in the baseline, `regression-baseline.md`, "Not in the baseline"; the harness turns it on for both). Tool and resource outputs are compared field by field.
7. **Baseline replay.** All 49 baseline behaviours run against the target through their ported tests (see Reuse assessment) and, as a control, the legacy suites run unchanged against the legacy tag, so a failure is attributed to the right side.
8. **Output.** A report of every request with legacy value, target value, verdict, and the list of masked fields and excluded headers. Differences are either zero or each carries a reason a person accepts (T-AC-6). Measured values the E1 text lacks (AC-2.9 body, AC-1.7 status, AC-11.7 headers, PII-02 runtime behaviour) are written back to the report as the new facts the target copies.
9. **Measurement mode** (for NFR-10 and NFR-12): the same harness replays the same load on both systems on the same machine and records relative figures (see NFR test plan).

## Reuse assessment

| Asset | Count | Reuse in the target | Change needed |
|---|---|---|---|
| Baseline backend JUnit tests #1 to #40 | 40 | Port to the target packages; same Spring Boot test style (ADR-002) | Constructor arguments gain a `Clock`. Baseline #20 asserts that `ReservationService` source text names neither `TechnicianAvailabilityService` nor `TRAVEL_BUFFER_MINUTES`; the target design lets it read a job through one Scheduling method, so #20 changes (flagged in `lld-specs/com-serviceforge-service.md`, for a person to approve). Baseline #38 expects `IllegalArgumentException`; the target throws a typed not-found exception (ADR-008), so its assertion changes. The two tests that call the dead 4-argument `bookJob` are updated to the 5-argument call (`modernization/analyse/dead-code-analysis.md`). No other assertion changes. |
| Baseline MCP tests #41 to #47 | 7 | Reuse nearly as-is: same stack (UP-04), `node --test dispatcher-mcp/test/feature-4.test.mjs` becomes part of the new `npm --prefix dispatcher-mcp test` script (T-24) | The tests start the built server over stdio; build output paths may move. |
| Baseline #48 (README phrases) | 1 | Reuse against the target README | README must contain the same required phrases. |
| Baseline #49 frontend test | 1 | Rewrite: it reads the Angular component source as text (`frontend/test/feature-2-screen.test.cjs:25-90`), which cannot apply to React | Replaced by Testing Library behaviour tests for PS-04, RP-14, RP-15, CR-11, CR-12; the checked behaviours are kept. |
| E1 gap scenarios (26 behavioural, 13 absence) | 39 | All 39 are ported as target tests (scenario anchors "gap AC-x.y") | They are E1 draft and not locked; each runs on the legacy first to prove it passes there. |
| Technician calendar screen | 0 baseline tests | None to reuse; tests are written before the port (T-21) | New: TA-05 to TA-07, BJ-08 to BJ-11 |
| Legacy live-backend MCP test (skipped) | 1 | Turned on in the harness | Needs a running backend URL. |

Counts of the table: 40 + 8 + 1 = 49 baseline rows, all accounted for.

## NFR test plan

Pinned numbers come from `modernization/scan/nfr-baseline.md` (locked) and `modernization/target/target-architecture.md` §6. A NEEDS-EVIDENCE budget keeps its marker; no pass threshold is invented for it.

| NFR | Test | Threshold | Measurement that sets it |
|---|---|---|---|
| NFR-01 hold 15 minutes | CR-06, RP-01 with fixed `Clock`: `expiresAt - createdAt` and expiry at the exact instant | exactly 15 minutes (`ReservationService.java:32`) | none needed |
| NFR-02 buffer 45 minutes | BJ-03: gaps of 30, 44, 45 minutes | 44 rejected, 45 accepted, half-open | none needed |
| NFR-03 5000 ms, redirects refused | BC-06 | call ends at 5000 ms; redirect refused (`dispatcher-mcp/src/backend.ts:53`, `:61`) | none needed |
| NFR-04 brief under 2048 bytes | DP-03 | `Buffer.byteLength` < 2048 | none needed |
| NFR-05 100 parts | DP-01 with 101 parts | 100 returned and `truncated` true | none needed |
| NFR-06 port 8080 | DG-02 container start and a default-config start | listens on 8080 by default; `server.port` overrides | none needed |
| NFR-07 quantity bound | SH-03 | 2147483647 accepted, 2147483648 refused | none needed |
| NFR-08 atomicity, one instance | BJ-07, RP-11 (baseline #40, #10) | exactly one winner; exactly one job from 16 concurrent bookings | none needed |
| NFR-09 idempotency | RP-05, RP-06 (baseline #5, #6, #7, #9) | 201 first, 200 replay, 409 changed content | none needed |
| NFR-10 response time | Harness measurement mode: same request set on legacy and target, same machine | NEEDS-EVIDENCE: relative budget only, target not slower than the legacy figure measured by the same run | Measure first: the legacy per-endpoint latency distribution from the harness; the statistic and the allowed ratio are set by a person from that measurement |
| NFR-11 availability | Health path check (DG-05) reports liveness | NEEDS-EVIDENCE: no uptime number; the test only asserts the state is reported | Owner states an availability target, then it is measured over a stated window |
| NFR-12 throughput | Harness load mode: same concurrent request mix against both systems | NEEDS-EVIDENCE: not worse than the legacy under the same load, serialised access kept (ADR-003) | Measure first: legacy sustained request rate and error rate at increasing concurrency; the owner sets the number |
| NFR-13 RPO and RTO | Restart test: restart the target, assert state is reseeded and holds are lost as in the legacy | NEEDS-EVIDENCE: no recovery number; behaviour equals the legacy (UP-03) | Owner states RPO and RTO if durability is ever wanted (new ADR) |
| NFR-14 authentication strength, rate limiting | CR-05, PC-04 assert the legacy release rule; a probe records that no authentication is demanded | NEEDS-EVIDENCE: no weaker than the legacy; no stronger target is set | Owner decides identity strength (ADR-007); then a threat model sets the tests |
| NFR-15 logging, metrics, audit | DG-05, PC-01 | NEEDS-EVIDENCE for any numeric target; fixed rule: no body, no PII in a log line | Owner states logging and audit requirements |
| NFR-16 coverage | Coverage report of the target against `modernization/analyse/coverage-map-raw.md` | NEEDS-EVIDENCE: not below the legacy file-reference ratio; the 49 baseline tests pass first | The ratio is read from the legacy coverage map (raw file); a person confirms it as the floor |

## Compliance test plan

Obligations from `modernization/scan/compliance-map.md` (locked) and the isolation designs of `modernization/target/target-architecture.md` §7. The threshold for each is a count of occurrences, taken from the obligation itself ("no field above is written to logs"), not an invented performance figure.

| Obligation | Named test | Threshold | Isolation design under test |
|---|---|---|---|
| PII-01 customer name: captured by the booking form, stored in `Job.customerName`, returned in `201` and `GET /api/jobs` | PC-01 log-capture test plus the contract replay of `POST /api/jobs` and `GET /api/jobs` | 0 log lines containing the name; booking and read return the field byte-identical to the legacy | Process-memory isolation; `RequestLogFilter` logs method, path, status, correlation id only |
| PII-02 customer name via MCP | PC-02 output test against a stub backend that returns `customerName`, run on the legacy server first (its runtime behaviour is NEEDS-EVIDENCE in the compliance map) and then the target | 0 occurrences of `customerName` or its value in any tool or resource output of the target; the legacy result is recorded as the new fact | Allow-list schema |
| PII-03 technician name | PC-03: technician endpoints GET only; MCP outputs carry only `id`, `name`, `region` of a technician | `POST`, `PUT`, `DELETE` change 0 technicians; 0 extra technician fields in MCP output | Process memory plus read-only exposure; exposure to the MCP host is by design and flagged |
| PII-04 reservation user and owner | PC-04: 403 for a stranger, 200 for owner, `dispatcher`, `admin`; log capture | stranger 403; the three allowed 200; 0 log lines containing an owner value | Process memory; value caller-claimed, never logged |
| Logging: no PII field is written to logs | PC-01, PC-04 and DG-05 across all containers (backend log, MCP stderr, frontend console) | 0 matches of any seeded PII value in any captured stream | `RequestLogFilter` design |
| Regulated data not found (no email, phone, address, government id, card, health, financial) | Static check in CI: search the target source and DTOs for those field names | 0 new fields of these kinds; a hit fails the build and goes to the owner | Scope control |
| Applicable regulation (GDPR, CCPA and so on) | No automated test is possible: NEEDS-EVIDENCE | not testable until the owner names the regulation (A-4) | none; listed as an open risk, not silently passed |
| Residency | No test: the system persists nothing; host region is outside the design (A-4) | not applicable until the owner states a rule | none |
| Isolation by process memory: nothing persisted | Restart test plus a dependency check that the target backend declares no database or file-store dependency | after restart state equals the seed; 0 persistence dependencies | ADR-006 |
| Per-tenant isolation | Not applicable: the legacy has no tenant concept (`target-architecture.md` §7) | not applicable | none |
| No authentication; any API caller can read PII-01 (E1 finding) | A probe records that an unauthenticated `GET /api/jobs` returns names; it is reported as an open risk, not a pass | recorded, not failed (ADR-007, conflict C-1) | none; surfaced for the owner |
