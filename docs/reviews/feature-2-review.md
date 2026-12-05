## 1. Requirements verification

Requirements source: `pipeline/features/feature-2-parts-reservation.md`. This is the learner-approved repository spec, used instead of Jira. No Jira fetch was made. Base is `ed99b54` and head is `8ac7767`.

- **AC-1 — Pass.** Every DoD item maps to an implementation path and a passing test. The mapping comes from `.pipeline-runs/20261203T063633-verify/qa/qa-summary.md`, which reports 40 backend tests with 0 failures. I read `ReservationService.java` (reserve, confirm, release, expireDue) and the diff.
  - DOD-01, DOD-03, DOD-04, DOD-06, DOD-07, DOD-08: `ReservationService.reserve` (validation, retry lookup and stock check under `synchronized(store)`). Tests: `sufficientAndExactStockReserveRequestedQuantity`, `insufficientAndZeroStockDoNotCreateReservationsOrBackorders`, `invalidUnknownAndUnscheduledRequestsAreRejected`, `requestIdsDistinguishRetriesFromNewAndChangedRequests`, `retriesReturnOriginalAndCurrentStatusAfterReleaseAndExpiry`, `simultaneousLastUnitRequestsHaveExactlyOneWinner`.
  - DOD-02: `catalogue` and `forJob` read the same store. Test: `catalogueAndJobReservationsUseSameStore`.
  - DOD-05: `ReservationController` plus `Feature2RestDefinitionOfDoneTest#apiErrorsForInvalidUnknownAndInsufficientRequests`.
  - DOD-09, DOD-10: `confirm` (critic gate, `CONFIRMED` idempotence, expiry-boundary check). Tests: `confirmationRequiresCriticSuccess`, `repeatConfirmationSkipsCriticAndReleasedOrExpiredCannotBeConfirmed`, `expiryBoundaryAndCriticCrossingBoundaryDoNotFinalize`.
  - DOD-11, DOD-12: `release` and `publishRelease`. Tests: `releaseRestoresStockOnlyOnce`, `onlyOwnerOrMockDispatcherOrAdminMayRelease`.
  - DOD-13: `expireDue` with `HOLD_DURATION` of 15 minutes. Test: `fifteenMinuteHoldsExpireBeforeEveryStockOperationAndOnlyOnce`.
  - DOD-14: `frontend/test/feature-2-screen.test.cjs` (Node suite exit 0). I did not inspect the Angular files, which are not in the diff.
  - DOD-15: `jobNotesAreDataAndCannotBypassRules`. Notes are stored only and are never interpreted.
  - DOD-16: `scheduledJobCanCheckStockReserveAndPassCriticConfirmation`, `reservationServiceDoesNotDependOnSchedulingBuffer`, `existingBookingOverlapAndFortyFiveMinuteBufferRemainUnchanged`.
  - DOD-17: `reserveBatch` builds local `parts`, `reservations` and `originals` copies, and calls `store.publishInventory(next)` once at the end. Tests: `laterBatchItemFailureDoesNotPublishAnyBatchChanges` and `Feature2RestDefinitionOfDoneTest#batchEndpointReturnsAllReservationsAndDoesNotPartiallyMutateOnFailure`.
  - DOD-18: `validateBatch` rejects duplicate SKUs. Cross-endpoint conflicts are in `reserve` and `reserveBatch`. Tests: `batchRejectsDuplicateSkusAndRequestIdsCannotCrossEndpointTypes`, `batchEndpointRejectsMalformedAndDuplicateSkuItems`.
  - DOD-19: `BatchRequestResult` compares the request, including item order, and `batchResult` supplies current status. Test: `batchReservesDistinctPartsAtomicallyAndTracksItemLifecycles`.
  - DOD-20: one `Reservation` per item, and the existing per-id `confirm` and `release` apply. The same test covers it.
- **AC-2 — Pass.** `ReservationService.reserveBatch` mutates only local `HashMap` copies. The single `store.publishInventory(next)` is the last statement, so a later throw happens before any publication. `laterBatchItemFailureDoesNotPublishAnyBatchChanges` covers a second-item `VALVE-01` shortage and a second-item `MISSING` SKU. It asserts that stock, reservations, `requests` and `batchRequests` are unchanged.
- **AC-3 — Pass.** `reserveBatch` returns the stored original reservations with current status and does not deduct again (`created=false`, status 200). Changed quantity and reordered items both give 409. Retry after release and confirm shows `RELEASED` and `CONFIRMED`, with stock unchanged.

## 2. Quality audit

- **Q-1 — Pass.** The change is a focused additive batch path. The batch validation mirrors the single-part rules, and the two paths do not disagree. Failures are thrown as errors, not returned as success. Observation: the diff also edits `pipeline/features/feature-3-dispatch-data-prerequisites.md`, correcting a stale statement. That is documentation only, and I record it under D-3.
- **Q-2 — Pass.** `BatchRequestResult` and `InventoryState` use `List.copyOf` and `Map.copyOf`. `validateBatch` copies items into `List.copyOf`. `BatchReservationResult` copies its list. The records are immutable, and `ReservePartsRequest` is compared by value in `MockDataStore.java`.
- **Q-3 — Pass.** Error messages name the SKU, for example "Insufficient stock for X", "Part not found: X" and "Duplicate SKU in batch: X", with no secrets. Tests exercise non-first-item failures (`VALVE-01` and `MISSING` in position 2), and the REST test asserts `containsString("VALVE-01")`.

## 3. Security review

- **S-1 — Fail.** `.pipeline-runs/20261203T063633-verify/review/hook-evidence.md` states that no hook events were recorded for the reviewed diff and that the code was written before this run. There is no native-host transcript or pre-write results for the exact reviewed writes. Missing evidence is not a pass.
- **S-2 — Pass.** Notes are stored as inert strings (`ReservationService.reserveBatch`, `ReservationController.text(body,"notes",true)`). They are never evaluated, and `jobNotesAreDataAndCannotBypassRules` covers this.
- **S-3 — Pass.** The controller accepts only integral JSON numbers for `jobId` and `quantity`. `validateBatch` enforces a non-empty items list, positive quantities, distinct SKUs and non-blank text. The job must be `SCHEDULED`, and the SKU must exist. Stock check and publication both run under `synchronized(store)`, so over-reservation is prevented. The concurrent last-unit test (`simultaneousLastUnitRequestsHaveExactlyOneWinner`) covers the single-part path, and the batch path uses the same lock. Batch concurrency has no dedicated test, which I note as an observation and not a failure.
- **S-4 — Fail.** Mock identity is documented as training-only: `MOCK_ROLES` in `ReservationService.java` and `pipeline/decisions/feature-2-decisions.md` say callers can impersonate users. The dependency audit is not triaged. `audit-summary.md` reports frontend 4 critical, 19 high, 32 moderate and 5 low, and dispatcher-mcp 1 high. `pipeline/risk-acceptance.md` does not exist, so there is no human risk acceptance.

## 4. Compliance

- **C-1 — Pass.** `pipeline/rules/no-overlap-booking.md` is the only committed rule. The diff does not touch booking or the 45-minute buffer. `reservationServiceDoesNotDependOnSchedulingBuffer` and `existingBookingOverlapAndFortyFiveMinuteBufferRemainUnchanged` pass.
- **C-2 — Pass.** There is no database or external service, and `ReservationService` uses constructor injection. The diff adds no Angular code, so there is no new HTTP call inside a component.
- **C-3 — Pass.** The requirements source is stated above: the approved repository spec at base `ed99b54` and head `8ac7767`, with no Jira fetch claimed.

## 5. Design alignment

- **D-1 — Pass.** The spec, the decision log addendum and `ReservationService` agree. Batches are atomic under the shared lock with a single publish. Expiry is lazy (`expireDue` runs before every operation, 15 minutes). Items have independent lifecycles. Confirmation goes through the critic gate. The ADR file `pipeline/feature-2-planning/architecture-adr.md` was not opened, so I rely on the decision log and spec for D-1.
- **D-2 — Pass.** `POST /api/reservations` is unchanged apart from an added cross-endpoint conflict check. The batch endpoint is additive and backend-only. No UI or MCP batch scope is added. The MCP acceptance run (`mcp-acceptance.json`) is all `pass` for the single-part tool.
- **D-3 — Pass.** Limitations stated:
  - The secrets-hook evidence is absent (S-1).
  - The dependency findings are untriaged (S-4).
  - Mentor approval is not claimed.
  - The diff includes the Feature 3 spec wording fix, which is outside Feature 2's artifact list.
  - Passing tests are not treated as a substitute for hook evidence.

**Verdict: No-Ship.** The code meets DOD-01 to DOD-20 and the profile's atomicity, retry, immutability and concurrency criteria. S-1 fails because there is no native secrets-hook evidence for the reviewed writes, and S-4 fails because the dependency audit is untriaged with no recorded risk acceptance. This blocks the training baseline and the C2 control demonstration, and any production release.
