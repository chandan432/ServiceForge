# Complexity routing table

Status: draft (agent-written; single pass, counted by `node scripts/re/e2-checks.mjs plan`). Classification: every score from `module-scores-raw` is a [Confirmed fact] (tool output, `modernization/target/module-scores-raw.md`); framework gap and NFR criticality are [Target intention] scores I assigned from `modernization/target/target-architecture.md` §4 and §6; a mode is a conclusion of the rule order, not a preference.

Denominator: 12 modules from `modernization/target/module-scores-raw.md` (Step 0 output, produced by the runner from tag `legacy-frozen-v1`). Scores 1 to 5, higher means harder or riskier; total 6 to 30.

Derivation notes:

- **Exclusion (rule 1).** [Confirmed fact] The exclusion list of `modernization/analyse/dead-code-analysis.md` names four members (`TechnicianAvailabilityService#bookJob/4`, `Job#setStatus/1`, `Technician#setName/1`, `Technician#setRegion/1`), not a whole module; each of their modules (`com.serviceforge.service`, `com.serviceforge.model`) also holds live code. So no module is routed to Exclude or defer. The four members are carried as scope notes in the backlog (T-03, T-06): the setters are not ported; the 4-argument overload is kept or its two tests updated.
- **Compliance (rule 2).** [Confirmed fact] Compliance 5 comes from the raw file (a module file is in a PII finding of `modernization/scan/cve-sast-secrets-report.md` or cited by `modernization/scan/compliance-map.md`). The scanner matched the identifier `customerName` and similar; `modernization/scan/compliance-map.md` says regulated data was not found. The rule still forces **Rewrite with compliance review** for every compliance-5 module; I do not soften it.
- **Behavioural complexity.** No override: all 12 proxy values are confirmed. Reason: the highest proxies (`service` 89.1, `dispatcher-mcp/src` 68.3, `controller` 44.1) match where the catalog puts the rules (45-minute buffer, atomic booking, holds, idempotency, lazy expiry; `modernization/specify/functional-requirements.md` AC-2.11, AC-5.11, AC-6.7).
- **Framework gap** (my score, from §4): 1 = same stack and API; 2 = same programming model, version move (Java 17 to 21, Boot 3.2.5 to current 3.x); 3 = same model plus a structural change in the target (ADR-003 lock, ADR-008 error advice, Clock injection); 4 = framework replaced but the part is thin; 5 = framework replaced and the part is a stateful screen (Angular to React, ADR-004).
- **NFR criticality** (my score, from §6): 5 = the module owns two or more pinned budgets or the atomicity guarantee (NFR-01, 02, 08, 09, or 03 to 05 and 07); 4 = owns one pinned budget plus NEEDS-EVIDENCE budgets; 2 = carries contract shape or screen behaviour but no numeric budget; 1 = no NFR owner in §6.

## Routing table

| Module | Coupling | Test coverage | Behavioural complexity | Compliance | Framework gap | NFR criticality | Total | Mode | Reasoning |
|---|---|---|---|---|---|---|---|---|---|
| `com.serviceforge` | 1 | 5 | 1 | 5 | 2 | 2 | 16 | Rewrite with compliance review | Compliance 5 forces this mode (rule 2); the file `ServiceForgeApplication.java` is one 27-line class with no branches (complexity 1, coupling 1). Framework gap 2: Java 17 to 21 and Boot 3.x, the CORS bean becomes `CorsConfig` (`target-architecture.md` §4). NFR 2: NFR-06 port 8080 only (§6). Test coverage 5 (0% of files referenced) so a test comes first (T-12). |
| `com.serviceforge.controller` | 4 | 2 | 5 | 5 | 3 | 4 | 23 | Rewrite with compliance review | Compliance 5 (rule 2). Complexity 5 confirmed (32 branches); coupling 4 (fan-out 53). Framework gap 3: same Spring MVC model but error mapping moves to `ApiErrorAdvice` (ADR-008). NFR 4: owns the 200 versus 201 idempotency status (NFR-09) and the NEEDS-EVIDENCE budgets NFR-10, 12, 14 (§6). |
| `com.serviceforge.data` | 4 | 1 | 3 | 5 | 3 | 5 | 21 | Rewrite with compliance review | Compliance 5 (rule 2). Framework gap 3: `synchronized` becomes one `ReentrantLock` (ADR-003, conflict C-4). NFR 5: owns NFR-08 atomicity and NFR-13, and holds the seed that F-11 pins (AC-11.1, AC-11.2). Fan-in 72 makes it a shared core, so it converts early. |
| `com.serviceforge.dto` | 4 | 4 | 2 | 5 | 2 | 2 | 19 | Rewrite with compliance review | Compliance 5 (rule 2): `BookJobRequest` carries `customerName`. Complexity 2 (no branches) and framework gap 2 (records and Bean Validation on Java 21), so the compliance review, not difficulty, is the cost. NFR 2: the JSON field names are frozen by UP-05 and ADR-013 but no numeric budget applies. Test coverage 4 (38%) means contract-replay tests (T-01) carry the proof. |
| `com.serviceforge.model` | 5 | 1 | 3 | 5 | 2 | 2 | 18 | Rewrite with compliance review | Compliance 5 (rule 2): `Job` carries `customerName`. Coupling 5 (fan-in 95) so it converts first. Framework gap 2, NFR 2 (field shapes AC-1.1, AC-1.2 only). The unreachable setters `Job#setStatus` and `Technician#setName` and `#setRegion` are not ported (dead-code exclusion list). |
| `com.serviceforge.service` | 5 | 1 | 5 | 5 | 3 | 5 | 24 | Rewrite with compliance review | Highest total. Compliance 5 (rule 2). Complexity 5 confirmed (65 branches). Framework gap 3: lock change, injected `Clock`, two distinct exception types (§5). NFR 5: owns NFR-01 (15 min), NFR-02 (45 min), NFR-08, NFR-09 (§6). Test coverage 1 (100% referenced) gives a safety net from the 49-test baseline. |
| `dispatcher-mcp/src` | 2 | 1 | 5 | 5 | 2 | 5 | 20 | Rewrite with compliance review | Compliance 5 (rule 2): `backend.ts` and `index.ts` appear in PII flows (PII-02, PII-03). The stack stays Node and TypeScript (UP-04); the framework gap is 2 because only `zod` moves (ADR-010). NFR 5: owns NFR-03, 04, 05, 07 (5000 ms, 2048 bytes, 100 parts, 2147483647). Complexity 5 confirmed (55 branches). Mode is the rule's, not a port-effort claim. |
| `frontend/src/app` | 1 | 1 | 1 | 1 | 4 | 1 | 9 | Automated transform | Compliance 1 so rule 3 applies. Two files, 34 lines, no branches (complexity 1, coupling 1, 100% referenced): the shell and module wiring map mechanically to a React root with the same heading text (AC-12.3). Framework gap 4 (NgModule bootstrap to React root), NFR 1 (no owner in §6). Least disruptive mode that works; Rewrite is not needed for a shell with no logic. ASSUMPTION: a codemod or scripted port plus human review stands in for "automated" (no tool is chosen in the inputs). |
| `frontend/src/app/models` | 3 | 1 | 2 | 5 | 2 | 2 | 15 | Rewrite with compliance review | Compliance 5 (rule 2): `job.model.ts` carries `customerName` (`modernization/scan/cve-sast-secrets-report.md`, Frontend model). The TypeScript types survive into React unchanged in shape (ADR-004), so framework gap 2 and complexity 2. Review focus is that no log or UI path outside AC-1.4 to AC-1.6 and AC-2.2 shows the name. |
| `frontend/src/app/parts-reservation` | 2 | 1 | 4 | 1 | 5 | 2 | 15 | Rewrite | Compliance 1 so rule 3 applies. Complexity 4 confirmed (11 branches) and framework gap 5: an Angular stateful screen with forms and message text fixed by AC-5.8 to AC-5.10 and AC-6.3, AC-6.4 must become a React component; no mechanical transform preserves that logic, so the least disruptive mode that works is Rewrite. NFR 2: NFR-16 only. 100% referenced by tests, but only one frontend test file exists (`modernization/document/c4-as-is/08-cicd.md`). |
| `frontend/src/app/services` | 3 | 3 | 1 | 1 | 4 | 2 | 14 | Automated transform | Compliance 1 so rule 3 applies. Two thin HTTP clients (58 lines, no branches, complexity 1): `HttpClient` calls map one-to-one to `fetch` calls with the same paths (AC-6.1, AC-3.4). Framework gap 4 (Angular `HttpClient` and observables to promises), NFR 2 (API base variable, §5 Configuration). ASSUMPTION as for the shell: scripted port plus review. Test coverage 3 (50%) so the contract replay (T-01) checks the paths. |
| `frontend/src/app/technician-calendar` | 1 | 5 | 4 | 5 | 5 | 2 | 22 | Rewrite with compliance review | Compliance 5 (rule 2): the template and component handle `customerName` (PII-01). Test coverage 5 (0% referenced) and framework gap 5 (stateful Angular screen to React), complexity 4 confirmed (7 branches). NFR 2. Tests for AC-1.4 to AC-1.6 and AC-2.2 to AC-2.6 are written before the port. |

Mode distribution: Rewrite with compliance review 9, Rewrite 1, Automated transform 2, Strangler 0, Lift-and-shift 0, Exclude or defer 0. Not routed to Rewrite: 11 of 12 modules are routed to a mode other than plain Rewrite (9 compliance reviews, 2 transforms). [Confirmed fact] No Strangler or Lift-and-shift row exists because no module scored a pattern that allows it: every legacy module either sits in a PII flow (rule 2 applies) or changes framework (Angular), and the backend and the MCP server are replaced in place rather than run beside the legacy.

## Feature to module map

Module ids are verbatim from the denominator. Source: the `Modules:` lines of `modernization/specify/functional-requirements.md`. The catalog also lists the `frontend/src` folder (the `main.ts` bootstrap) for F-12; it is not a module of the denominator, so its file is routed with `frontend/src/app` (task T-18).

| Feature | Module(s) |
|---|---|
| F-1 | `com.serviceforge.controller`, `com.serviceforge.service`, `com.serviceforge.data`, `com.serviceforge.model`, `frontend/src/app/technician-calendar`, `frontend/src/app/services`, `frontend/src/app/models` |
| F-2 | `com.serviceforge.controller`, `com.serviceforge.dto`, `com.serviceforge.service`, `com.serviceforge.data`, `com.serviceforge.model`, `frontend/src/app/technician-calendar`, `frontend/src/app/services` |
| F-3 | `com.serviceforge.controller`, `com.serviceforge.dto`, `com.serviceforge.service`, `com.serviceforge.data`, `com.serviceforge.model` |
| F-4 | `com.serviceforge.controller`, `com.serviceforge.service`, `com.serviceforge.data`, `com.serviceforge.model`, `frontend/src/app/parts-reservation`, `frontend/src/app/services`, `frontend/src/app/models` |
| F-5 | `com.serviceforge.controller`, `com.serviceforge.dto`, `com.serviceforge.service`, `com.serviceforge.data`, `com.serviceforge.model`, `frontend/src/app/parts-reservation`, `frontend/src/app/services`, `frontend/src/app/models` |
| F-6 | `com.serviceforge.controller`, `com.serviceforge.service`, `com.serviceforge.data`, `com.serviceforge.model`, `frontend/src/app/parts-reservation`, `frontend/src/app/services` |
| F-7 | `dispatcher-mcp/src`, `com.serviceforge.controller` |
| F-8 | `dispatcher-mcp/src`, `com.serviceforge.controller` |
| F-9 | `dispatcher-mcp/src`, `com.serviceforge.controller` |
| F-10 | `dispatcher-mcp/src` |
| F-11 | `com.serviceforge`, `com.serviceforge.data`, `com.serviceforge.model` |
| F-12 | `frontend/src/app`, `frontend/src/app/technician-calendar`, `frontend/src/app/parts-reservation` |

All 12 features map to at least one module. (`com.serviceforge.controller` appears for F-7 to F-9 because the MCP tools call its HTTP endpoints.)

## Conversion order

[Target intention] Shared and core modules first, then the transforms, then the screens. There is no Strangler row, so no facade or feature flag is required; dependants wait only on the module whose contract they use.

| Wave | Modules | Why here |
|---|---|---|
| 0 | none converted: parity harness and CI gates (T-01, T-02) | every later wave is judged against them (ADR-009, ADR-010) |
| 1 | `com.serviceforge.model`, `com.serviceforge.dto` | fan-in 95 and 85; everything depends on their shapes |
| 2 | `com.serviceforge.data` | owns the lock and the seed; fan-in 72 |
| 3 | `com.serviceforge.service` | needs model, dto, data; owns NFR-01, 02, 08, 09 |
| 4 | `com.serviceforge.controller`, `com.serviceforge` | need the services; add `ApiErrorAdvice`, `CorsConfig`, health, logging |
| 5 | `dispatcher-mcp/src` | depends only on the frozen REST contract (ADR-005); can start once the contract replay exists (wave 0) and is run against the target after wave 4 |
| 6 | `frontend/src/app/models`, `frontend/src/app/services`, `frontend/src/app` | transforms and types the screens need |
| 7 | `frontend/src/app/parts-reservation`, `frontend/src/app/technician-calendar` | highest framework gap; need waves 4 and 6 |

If one module slips a sprint:

- `model` or `dto` slips: waves 2 to 4 all slip with it (blocking). Mitigation: T-03 and T-04 start in the first sprint after the harness.
- `data` or `service` slips: `controller` and the target-side MCP and frontend runs slip; the MCP port itself (T-14 to T-17) and the frontend transforms (T-18 to T-20) can proceed against the legacy backend, because the contract is frozen (UP-05).
- `controller` slips: the end-to-end parity run (T-25) slips and the screens cannot be verified against the target; screens may be built against the legacy backend at tag `legacy-frozen-v1`.
- `dispatcher-mcp/src` slips: no other module depends on it; release the backend and frontend, and record F-7 to F-10 as not yet delivered.
- A screen slips: the other screen and the backend can ship; F-12 (the page) depends on both screens, so the page waits.
