# Modernization plan

Status: draft (agent-written; a person approves). Inputs cited, never reopened: `modernization/target/target-architecture.md`, `modernization/target/adr-log.md` (all records Proposed), `modernization/target/complexity-routing-table.md`. Tags: [Confirmed fact], [Target intention], [ASSUMPTION].

## Migration strategy

- [Target intention] **Rebuild in place of the legacy, no parallel run.** The three containers stay (`Backend API`, `Frontend SPA`, `Dispatcher MCP Server`; `modernization/target/target-architecture.md` §4). The routing found no Strangler or Lift-and-shift module (`modernization/target/complexity-routing-table.md`, Routing table), so no facade or feature flag is planned.
- [Target intention] **Parity first.** Before any module converts, T-01 builds the equivalence harness: the 49 locked baseline behaviours (`modernization/document/test-baseline/regression-baseline.md`) plus a request replay against tag `legacy-frozen-v1` and the target (ADR-009). It also measures the NEEDS-EVIDENCE legacy behaviours, notably the failed-validation response of `POST /api/jobs` (AC-2.9).
- [Target intention] **Order**: model and dto, then data, service, controller and root; the MCP server in parallel once the harness exists; frontend models, services and shell; then the two screens (wave table in `complexity-routing-table.md`, Conversion order).
- [Target intention] **Modes**: 9 modules Rewrite with compliance review, 1 Rewrite (`frontend/src/app/parts-reservation`), 2 Automated transform (`frontend/src/app`, `frontend/src/app/services`). Each compliance-review module has a named reviewer step in its task (T-13 for the backend, T-17 for the MCP server, T-21 for the calendar screen).
- [Target intention] **Contract frozen**: every `/api` path, status and JSON field stays (UP-05, ADR-013); additive scope is limited to logging, a health endpoint, security headers, configurable CORS and images (ADR-010, ADR-011, ADR-012; assumption A-8).
- [Confirmed fact] Out of scope, not planned: job completion or cancellation, technician create or edit, skill enforcement, region assignment (`modernization/specify/functional-requirements.md`, Not catalogued). The unreachable members on the dead-code exclusion list are not ported (`modernization/analyse/dead-code-analysis.md`, Exclusion list).
- [ASSUMPTION] Sprint length and team size are not given in any input; sprints below are ordered units, not durations. Estimates are relative (S, M, L), not hours.
- [Confirmed fact] Build and test commands for each container are those of `target-architecture.md` §4; the `lint` and `test` scripts do not exist in the legacy and are created by T-02 and T-24 (`frontend/package.json:4-7`, `dispatcher-mcp/package.json:6-9`).

## EPIC structure

EPICs are created here; E1 produced no backlog.

| EPIC | Name | Modules | Features | Tasks |
|---|---|---|---|---|
| EP-1 | Parity harness and delivery gates | none (cross-cutting) | all | T-01, T-02 |
| EP-2 | Backend core: model, dto, store, services | `com.serviceforge.model`, `com.serviceforge.dto`, `com.serviceforge.data`, `com.serviceforge.service` | F-1 to F-6, F-11 | T-03 to T-08 |
| EP-3 | Backend API surface and cross-cutting | `com.serviceforge.controller`, `com.serviceforge` | F-1 to F-6, F-11 | T-09 to T-13 |
| EP-4 | Dispatcher MCP Server | `dispatcher-mcp/src` | F-7 to F-10 | T-14 to T-17 |
| EP-5 | Frontend SPA | `frontend/src/app`, `frontend/src/app/models`, `frontend/src/app/services`, `frontend/src/app/parts-reservation`, `frontend/src/app/technician-calendar` | F-1, F-2, F-4 to F-6, F-12 | T-18 to T-22 |
| EP-6 | Packaging, test ports and release readiness | all containers | all | T-23 to T-25 |

## Sprint plan

Respects the conversion order. Sprints are relative units (ASSUMPTION above).

| Sprint | Goal | Tasks | Exit check |
|---|---|---|---|
| S0 | Harness and gates exist; version lines resolved (A-1) | T-01, T-02 | harness runs the 49 baseline behaviours against the legacy tag; gates run once and first-run results are recorded |
| S1 | Wave 1 and 2 | T-03, T-04, T-05 | model, dto and store compile; seed equals AC-4.8, AC-11.1, AC-11.2 |
| S2 | Wave 3 | T-06, T-07, T-08 | baseline tests 10 and 40 (one winner, one job from 16 concurrent bookings) pass on the target |
| S3 | Wave 4 | T-09, T-10, T-11, T-12, T-13 | contract replay equals the legacy for all 14 endpoints; PII-01, 03, 04 log tests pass; compliance review of the backend recorded |
| S3 (parallel) | Wave 5 | T-14, T-15, T-16, T-17 | MCP contract tests pass against a stub backend and against the target; `zod` advisory cleared or escalated |
| S4 | Wave 6 | T-18, T-19, T-20 | shell, types and clients build; paths equal AC-6.1 and AC-3.4 evidence |
| S5 | Wave 7 | T-21, T-22 | screen texts equal the AC strings; calendar compliance review recorded |
| S6 | Release readiness | T-23, T-24, T-25 | images build; ported legacy suites pass; full parity run and CVE gates green or recorded as risks |

Slip rule: see `complexity-routing-table.md`, Conversion order, "If one module slips a sprint".

## Known gaps

1. [ASSUMPTION] Sprint length, team size and calendar dates are not in any input; the plan gives order and relative size only.
2. [ASSUMPTION] "Automated transform" for `frontend/src/app` and `frontend/src/app/services` assumes a scripted port plus human review; no codemod product is named in the inputs.
3. [ASSUMPTION] Owner roles in the risk register and backlog are generic role names (for example Backend lead, Compliance reviewer); no named people or teams exist in the inputs, and whether a compliance reviewer role exists in the owner's organisation is unknown (A-4: the governing regulation is NEEDS-EVIDENCE).
4. [Confirmed fact] Nine modules route to compliance review on a pattern match for `customerName` while `modernization/scan/compliance-map.md` finds no regulated data; the plan keeps the rule and does not lower the review effort. The owner may narrow the review scope at the gate.
5. Version lines (Spring Boot 3.x line, React, Vite, Node 22, `zod` release, Maven plugins) are unverified (A-1); T-02 resolves them in S0.
6. The `plan` check (`node scripts/re/e2-checks.mjs plan`) could not be run by me (no shell in this invocation); the runner runs it. I applied its rules by reading `scripts/re/e2-checks.mjs`: one routing row per module, six scores, one of six modes, a feature map row per feature, an AC id and an evidence link on every task.
7. `NEEDS-EVIDENCE` values stay open until T-01 measures them: AC-2.9 response, NFR-10, NFR-11, NFR-12, NFR-13, NFR-14, NFR-15, NFR-16 (risk register R-06 to R-10).
8. The ADR records are all Proposed; the plan treats them as the approved constraints it was told to consume.
