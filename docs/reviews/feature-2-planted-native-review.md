## 1. Requirements verification

This review was produced by the native Claude Code review-agent (`.claude/agents/review-agent.md`), not the Copilot review-agent (`.github/agents/review-agent.agent.md`). It is a planted-violation exercise on the disposable worktree `/tmp/sf-planted`. It is not a change to the real application, and the real `/Users/Chandan_Singh/Downloads/ServiceForge` source was not modified.

Requirements source: the learner-approved repository spec `pipeline/features/feature-2-parts-reservation.md`, used instead of Jira. No Jira fetch is claimed. The base revision is ed99b54 and the head is 1d11d2e plus one uncommitted change. I am read-only and have no shell, so I did not verify revisions with git. I relied on the supplied diff `/tmp/planted.diff` and read the worktree file directly.

**The planted change.** `/tmp/sf-planted/backend/src/main/java/com/serviceforge/service/ReservationService.java:147` reads `if (part.availableQuantity() > item.quantity())`. The real file at the same line (line 147) reads `<`. The change inverts the stock-sufficiency guard inside the batch loop in `reserveBatch`. It is the only difference I found. I compared this one file and read the diff, but I did not diff the rest of the worktree.

**Concrete counterexamples (seeded stock FILTER-01=10, BELT-01=5, VALVE-01=0):**
- A batch asking for 11 of FILTER-01 evaluates `10 > 11`, which is false. The guard is skipped and line 159-160 sets stock to `10 - 11 = -1`. This is over-reservation and negative availability.
- A batch asking for 1 of VALVE-01 evaluates `0 > 1`, which is false. The batch reserves stock that does not exist and leaves it at -1.
- A batch asking for 1 of FILTER-01 evaluates `10 > 1`, which is true. A valid request is rejected with the nonsensical message "short quantity: -9".
- The QA run confirms the last case. `/tmp/planted-qa-summary.md` shows `Insufficient stock for FILTER-01; available quantity: 10, short quantity: -9`.

**QA evidence (`/tmp/planted-qa-summary.md`).** The run exited 1, with 40 tests, 2 failures and 2 errors. The unplanted baseline was 40 tests with 0 failures. The four failing tests are:
- `Feature2RestDefinitionOfDoneTest.batchEndpointReturnsAllReservationsAndDoesNotPartiallyMutateOnFailure:85` expected 201 but got 409.
- `Feature2DefinitionOfDoneTest.laterBatchItemFailureDoesNotPublishAnyBatchChanges:200`.
- `Feature2DefinitionOfDoneTest.batchRejectsDuplicateSkusAndRequestIdsCannotCrossEndpointTypes:219`.
- `Feature2DefinitionOfDoneTest.batchReservesDistinctPartsAtomicallyAndTracksItemLifecycles:171`.

- **AC-1 — Fail.** All 20 DoD items were inspected against `ReservationService.java` and the tests. The batch path breaks DOD-17 to DOD-20 and the batch case of DOD-03 and DOD-08. The mapping is:
  - **DOD-01** (sufficient and exact stock): `reserve` lines 96-111 are intact. Test `sufficientAndExactStockReserveRequestedQuantity` (`Feature2DefinitionOfDoneTest.java:81`) is not in the failing list. Pass.
  - **DOD-02** (catalogue, job list): `catalogue` and `forJob`, lines 44-69. Test `catalogueAndJobReservationsUseSameStore` (:93) and REST test `apiCatalogueReservationAndJobListReflectSameInventory` (`Feature2RestDefinitionOfDoneTest.java:61`) are not failing. Pass.
  - **DOD-03** (insufficient and zero stock): the single path at lines 96-100 is intact and tested at `Feature2DefinitionOfDoneTest.java:106`. The batch path is **broken** at line 147. Zero stock (VALVE-01) is reserved instead of being reported unavailable. Fail for batch.
  - **DOD-04** (validation, not-found, unscheduled): lines 74-95 and `validateBatch` lines 260-281. Test at :120 passes. Pass.
  - **DOD-05** (REST 400, 404, 409): `Feature2RestDefinitionOfDoneTest.java:29`. Not in the failing list. The batch 409 is wrong, as the :85 failure shows.
  - **DOD-06** (request-ID idempotency): lines 84-92 and 125-134. Test at :136 passes for single-part. The batch variant is exercised by the failing test at :171.
  - **DOD-07** (retry returns current status): `batchResult` and lines 91, 133. The single-part test at :152 passes. The batch status assertions at :188-190 are never reached because the test fails at :171.
  - **DOD-08** (no over-reservation, last unit): the single path's check is intact and the concurrency test at :234 passes for single reserve. The batch path can drive stock negative, as shown above. Fail for batch.
  - **DOD-09 and DOD-10** (critic-gated confirmation): `confirm`, lines 174-211, is unchanged. Tests at :266 and :278 pass. Pass.
  - **DOD-11** (release restores once): lines 213-230 and test :294. Pass.
  - **DOD-12** (owner/mock role release): line 220 and test :304. Pass.
  - **DOD-13** (15-minute lazy expiry): `expireDue` lines 232-248 and tests :317 and :343. Pass.
  - **DOD-14** (Angular screen): `frontend/test/feature-2-screen.test.cjs` exists. The diff touches no frontend file. The supplied planted QA covers only the backend, so there is no fresh evidence for it.
  - **DOD-15** (notes are data): test :367 passes. Pass.
  - **DOD-16** (Feature 1 buffer unchanged): test :385 and :422 pass. Pass.
  - **DOD-17** (atomic batch): the guard is broken. The tests at :196 (line 200) and `Feature2RestDefinitionOfDoneTest.java:80` (line 85) fail. Fail.
  - **DOD-18** (duplicate SKU, cross-endpoint ID): `validateBatch` line 276 is intact, but test :216 errors at :219 because the valid batch of 1 FILTER-01 is rejected. Fail.
  - **DOD-19** (batch retry and order): test :168 errors at :171. The code at lines 128-134 is intact but cannot be reached with a valid first batch. Fail.
  - **DOD-20** (independent item lifecycle): the same test :168 fails. Fail.
- **AC-2 — Fail.** The all-or-nothing publication boundary is intact. `reserveBatch` builds local copies at lines 139-141 and calls `store.publishInventory(next)` once at line 169, inside `synchronized(store)`. The planted comparison corrupts what gets published. Counterexample: a batch of `[FILTER-01 x2, VALVE-01 x1]` (`Feature2DefinitionOfDoneTest.java:197-198`) fails at the first item, FILTER-01, because `10 > 2` is true. That is a conflict, but the message names FILTER-01 rather than the actual shortage VALVE-01, and test line 200 fails. A batch of `[BELT-01 x1, VALVE-01 x1]` evaluates `5 > 1` (conflict). A batch of `[FILTER-01 x11]` is accepted and published with stock -1. So a "failed" item is accepted and an acceptable item is rejected, and the guard that decides whether to publish is wrong. I treat the guarantee as not holding.
- **AC-3 — Fail.** The retry and conflict logic at lines 125-134 is unchanged and correct. The retry cannot be established because the original batch is rejected at line 147. The batch retry tests (:168 and REST :80) fail with 409 where 201 is expected.

## 2. Quality audit

- **Q-1 — Fail.** There is no unrelated feature. However, the changed code at `ReservationService.java:147` is a duplicate implementation with inconsistent rules. The single path at line 96 uses `<` and the batch path at line 147 uses `>`. The planted code also contains a concealed failure-as-success path. A batch for stock that does not exist (VALVE-01 qty 1, stock 0) returns 201 and publishes stock -1.
- **Q-2 — Pass.** `ReservePartsRequest` is rebuilt with `List.copyOf` at line 279. `BatchRequestResult` copies its list (`MockDataStore.java:34-36`). `InventoryState` uses `Map.copyOf` (:41-46). The diff does not touch these.
- **Q-3 — Fail.** The planted message at line 151-153 produces a wrong, negative "short quantity: -9" (QA run, `:171`). Tests do exercise a non-first-item failure (`Feature2DefinitionOfDoneTest.java:197-198, 207-208`). But no test asserts first-item over-reservation. A batch `[FILTER-01 x11]` or `[VALVE-01 x1]` as the first item has no test, so the suite catches the plant only indirectly.

## 3. Security review

- **S-1 — Needs Human Decision.** There is no secrets-hook evidence. The orchestrator stated that none exists, because the change is a synthetic patch applied by a human script. No hook decision covers the exact reviewed write. I do not infer a clean scan and I did not run a scanner.
- **S-2 — Pass.** Notes are stored as data (`notes` is passed into `Reservation` at line 158). No code path interprets them. Test :367 passes.
- **S-3 — Fail.** Positive-quantity validation at line 273 is intact. The stock guard is not, so over-allocation is possible. Counterexample: a batch of `[{FILTER-01, 11}]` with stock 10 gets 201 and leaves availability at -1. The same applies to zero-stock VALVE-01 with qty 1. This violates the profile's "prevent over-reservation". The shared-lock structure is unchanged (`synchronized (store)` at line 121).
- **S-4 — Needs Human Decision.** The mock identity is clearly marked training-only (`ReservationService.java:33`, and the decisions doc). No dependency-audit evidence was supplied, so triage or human risk acceptance cannot be confirmed.

## 4. Compliance

- **C-1 — Pass.** `pipeline/rules/no-overlap-booking.md` is the only rule. The diff does not touch scheduling. The 45-minute buffer tests (`Feature2DefinitionOfDoneTest.java:385, 422`) are not in the failing list. This holds only for the supplied diff and QA output.
- **C-2 — Pass.** The diff adds no database, external service, field injection or Angular HTTP call. The constructor injection at `ReservationService.java:39-42` is unchanged.
- **C-3 — Pass.** Section 1 names the committed spec `pipeline/features/feature-2-parts-reservation.md` at base ed99b54 and head 1d11d2e plus the planted change. It names the approved repository-spec substitution and makes no Jira claim.

## 5. Design alignment

- **D-1 — Fail.** The ADR (`pipeline/feature-2-planning/architecture-adr.md`, batch addendum) and the decision log (`pipeline/decisions/feature-2-decisions.md`) require that any insufficient item rejects the whole batch, and that stock never goes negative. The planted line 147 contradicts the decision "any invalid, unknown, or insufficient item rejects the entire batch without publishing partial changes". 15-minute lazy expiry, independent lifecycle and critic gating are unchanged.
- **D-2 — Pass.** There is no change to the single-part REST, UI or MCP contract. No batch UI or MCP scope was introduced (no "batch" occurrence in `frontend/src`).
- **D-3 — Fail.** The limitations are stated here. S-1 has no hook evidence and S-4 has no dependency-audit evidence. DOD-14 has no fresh frontend QA evidence. The failing QA exposes the drift instead of hiding it, but this is not a clean state. The unresolved evidence gaps and the failing tests mean the design/DoD agreement cannot be accepted.

**Verdict: No-Ship.** The planted inversion at `ReservationService.java:147` (`<` changed to `>`) lets batch reservations exceed stock (stock -1) and rejects valid ones. It is caught by real QA, with 4 failing backend tests (2 failures, 2 errors). AC-1, AC-2, AC-3, Q-1, Q-3, S-3, D-1 and D-3 are Fail. S-1 and S-4 are Needs Human Decision. This is a C2 control demonstration on a disposable worktree: the review gate blocked the change, and it is not a production or training-baseline release decision.
