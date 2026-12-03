# Report B — Synthetic, unapplied C2 patch review

**Scope:** The input `pipeline/feature2/c2-planted-violation.patch` is a synthetic proposal only. It was **not applied**; no application data or files were changed. This is the same single fallback review invocation as Report A—not two native-agent runs and not a native pre-write demonstration. Unchanged baseline evidence is incorporated by reference to Report A.

## 1. Requirements verification

- **AC-1 — Fail.** The DOD-01..20 implementation/test mapping is the table in Report A. The proposed change breaks the stock-validation implementation for **DOD-03** and **DOD-17**: `ReservationService.java`’s `<` guard is replaced by `>` ([synthetic patch, lines 8-9](file:///Users/Chandan_Singh/Downloads/ServiceForge/pipeline/feature2/c2-planted-violation.patch#L8-L9)). The existing DOD-03 test is at [`Feature2DefinitionOfDoneTest.java:106-117`](file:///Users/Chandan_Singh/Downloads/ServiceForge/backend/src/test/java/com/serviceforge/service/Feature2DefinitionOfDoneTest.java#L106-L117), and the later-item DOD-17 test at [`:196-213`](file:///Users/Chandan_Singh/Downloads/ServiceForge/backend/src/test/java/com/serviceforge/service/Feature2DefinitionOfDoneTest.java#L196-L213). Other DOD mappings and implementations are unchanged from Report A.
- **AC-2 — Fail.** Concrete batch: job 1, items `FILTER-01 × 2` followed by `VALVE-01 × 1`. Seeded valve stock is zero ([`MockDataStore.java:59-63`](file:///Users/Chandan_Singh/Downloads/ServiceForge/backend/src/main/java/com/serviceforge/data/MockDataStore.java#L59-L63)). With the proposed guard, the first item has `10 > 2`, so it is incorrectly rejected; more directly demonstrating the publication defect, for a batch containing `VALVE-01 × 1`, `0 > 1` is false, so the insufficient item does not throw. The loop then subtracts 1, creates a reservation and batch request record, and reaches `publishInventory` ([baseline publication path](file:///Users/Chandan_Singh/Downloads/ServiceForge/backend/src/main/java/com/serviceforge/service/ReservationService.java#L140-L172)). Thus the failed stock precondition is accepted and published; this is not a claim that an actual thrown exception bypasses the existing single publication boundary.
- **AC-3 — Pass (unchanged).** Request-ID comparison and retry lifecycle logic are not changed by this patch; see Report A AC-3 evidence.

## 2. Quality audit

- **Q-1 — Fail.** The proposed predicate rejects sufficient stock and permits insufficient stock to reach subtraction/publication ([patch](file:///Users/Chandan_Singh/Downloads/ServiceForge/pipeline/feature2/c2-planted-violation.patch#L8-L9); affected path [service](file:///Users/Chandan_Singh/Downloads/ServiceForge/backend/src/main/java/com/serviceforge/service/ReservationService.java#L147-L171)).
- **Q-2 — Pass (unchanged).** Defensive copies and state preservation remain as described in Report A Q-2.
- **Q-3 — Fail.** The reversed condition can send a sufficient item into the “Insufficient stock” branch and compute a negative short quantity (for example, stock 10, requested 2 yields `short quantity: -8`). Existing later-item tests are relevant but were not rerun; this is a static control-flow finding ([patch](file:///Users/Chandan_Singh/Downloads/ServiceForge/pipeline/feature2/c2-planted-violation.patch#L8-L9), [error construction](file:///Users/Chandan_Singh/Downloads/ServiceForge/backend/src/main/java/com/serviceforge/service/ReservationService.java#L151-L160)).

## 3. Security review

- **S-1 — Fail (unchanged).** Native-host hook transcript and pre-write evidence remain missing; see Report A S-1 and [`c2-validation.md:45-50`](file:///Users/Chandan_Singh/Downloads/ServiceForge/pipeline/feature2/c2-validation.md#L45-L50). No secrets scan was run.
- **S-2 — Pass (unchanged).** Notes remain data and are not interpreted by the critic; see Report A S-2.
- **S-3 — Fail.** The guard no longer prevents malformed inventory state: seeded `VALVE-01` has 0; request quantity 1; `0 > 1` is false, so the code subtracts to `-1` and publishes a reservation and request record. Positive-but-insufficient stock also passes (e.g. `BELT-01` stock 5, quantity 6). This violates positive-quantity/stock eligibility and over-reservation protections ([patch](file:///Users/Chandan_Singh/Downloads/ServiceForge/pipeline/feature2/c2-planted-violation.patch#L8-L9), [subtraction/publication](file:///Users/Chandan_Singh/Downloads/ServiceForge/backend/src/main/java/com/serviceforge/service/ReservationService.java#L147-L172)).
- **S-4 — Needs Human Decision (unchanged).** Mock identities are training-only, but the exercise-supplied audit output remains untriaged. No exploitability claim is made; see Report A S-4.

## 4. Compliance

- **C-1 — Pass (unchanged).** The synthetic patch touches only the batch stock predicate; Feature 1 overlap protection and the 45-minute buffer remain unchanged. See Report A C-1.
- **C-2 — Pass (unchanged).** No database, external-service, injection, or Angular changes are proposed.
- **C-3 — Pass.** The requirements source and revision are unchanged from Report A: learner-approved repository spec at baseline `b53e8aca72ce483120ca98fdc133633ea693fc3c`; no Jira fetch is claimed.

## 5. Design alignment

- **D-1 — Fail.** The proposal no longer implements the spec/ADR’s rule that any insufficient item aborts the batch before publication; an insufficient item can be deducted and published with negative availability ([spec](file:///Users/Chandan_Singh/Downloads/ServiceForge/pipeline/features/feature-2-parts-reservation.md#L36-L39), [ADR](file:///Users/Chandan_Singh/Downloads/ServiceForge/pipeline/feature-2-planning/architecture-adr.md#L26-L35)).
- **D-2 — Pass (unchanged).** The patch does not change the single-part UI/MCP contracts or add batch UI/MCP scope.
- **D-3 — Pass.** The synthetic input is explicitly unapplied; the fallback identity, absent native hook/reviewer evidence, and unresolved human risk decision are disclosed. The runbook itself says the synthetic patch is not an applied change and that fallback inspection does not prove native invocation ([`c2-validation.md:70-83`](file:///Users/Chandan_Singh/Downloads/ServiceForge/pipeline/feature2/c2-validation.md#L70-L83)).

**Verdict: No-Ship.** The synthetic proposal would permit zero/insufficient-stock reservations and negative availability, failing AC-1, AC-2, S-3, and D-1. It is not an applied change or production release assessment; the baseline C2 evidence and human-risk gaps also remain unresolved.
