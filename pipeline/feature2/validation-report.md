# C1 validation report — Feature 2 Parts Reservation

## Result

The local backend, frontend, and MCP checks passed. The backend suite ran 40
tests with no failures, errors, or skips, including the new atomic batch
reservation tests; the frontend screen test passed; the MCP build succeeded
and all 9 MCP protocol/live-backend tests passed. The exact commands and
captured results are in
[validation-backend.txt](./validation-backend.txt),
[validation-frontend.txt](./validation-frontend.txt), and
[validation-mcp.txt](./validation-mcp.txt).

The QA-agent instructions and CI workflow are present in the branch. GitHub
Actions initially failed because `npm ci` had no frontend lockfile. Adding
`frontend/package-lock.json` fixed the clean-install step; the rerun passed on
commit `a61c17a`. The live MCP check used a separately started, seeded backend
on loopback and released its test reservation.

## Definition-of-Done mapping

| Ref | Test(s) | Result |
|---|---|---|
| DOD-01 | `Feature2DefinitionOfDoneTest#sufficientAndExactStockReserveRequestedQuantity` | Pass |
| DOD-02 | `Feature2DefinitionOfDoneTest#catalogueAndJobReservationsUseSameStore` | Pass |
| DOD-03 | `Feature2DefinitionOfDoneTest#insufficientAndZeroStockDoNotCreateReservationsOrBackorders` | Pass |
| DOD-04 | `Feature2DefinitionOfDoneTest#invalidUnknownAndUnscheduledRequestsAreRejected` | Pass |
| DOD-05 | `Feature2RestDefinitionOfDoneTest#apiErrorsForInvalidUnknownAndInsufficientRequests` | Pass |
| DOD-06 | `Feature2DefinitionOfDoneTest#requestIdsDistinguishRetriesFromNewAndChangedRequests` | Pass |
| DOD-07 | `Feature2DefinitionOfDoneTest#retriesReturnOriginalAndCurrentStatusAfterReleaseAndExpiry` | Pass |
| DOD-08 | `Feature2DefinitionOfDoneTest#simultaneousLastUnitRequestsHaveExactlyOneWinner` | Pass |
| DOD-09 | `Feature2DefinitionOfDoneTest#confirmationRequiresCriticSuccess` | Pass |
| DOD-10 | `Feature2DefinitionOfDoneTest#repeatConfirmationSkipsCriticAndReleasedOrExpiredCannotBeConfirmed`; `#expiryBoundaryAndCriticCrossingBoundaryDoNotFinalize` | Pass |
| DOD-11 | `Feature2DefinitionOfDoneTest#releaseRestoresStockOnlyOnce` | Pass |
| DOD-12 | `Feature2DefinitionOfDoneTest#onlyOwnerOrMockDispatcherOrAdminMayRelease` | Pass |
| DOD-13 | `Feature2DefinitionOfDoneTest#fifteenMinuteHoldsExpireBeforeEveryStockOperationAndOnlyOnce`; `#expiryBoundaryAndCriticCrossingBoundaryDoNotFinalize` | Pass |
| DOD-14 | `screen delegates stock, reserve, confirm and release; displays unavailable and critic failure` in `frontend/test/feature-2-screen.test.cjs` | Pass. Component/service behavior, template bindings, and app registration are checked without a browser. |
| DOD-15 | `Feature2DefinitionOfDoneTest#jobNotesAreDataAndCannotBypassRules` | Pass |
| DOD-16 | `Feature2DefinitionOfDoneTest#scheduledJobCanCheckStockReserveAndPassCriticConfirmation`; `#reservationServiceDoesNotDependOnSchedulingBuffer`; `#existingBookingOverlapAndFortyFiveMinuteBufferRemainUnchanged` | Pass |
| DOD-17 | `Feature2DefinitionOfDoneTest#laterBatchItemFailureDoesNotPublishAnyBatchChanges`; `Feature2RestDefinitionOfDoneTest#batchEndpointReturnsAllReservationsAndDoesNotPartiallyMutateOnFailure` | Pass |
| DOD-18 | `Feature2DefinitionOfDoneTest#batchRejectsDuplicateSkusAndRequestIdsCannotCrossEndpointTypes`; `Feature2RestDefinitionOfDoneTest#batchEndpointRejectsMalformedAndDuplicateSkuItems` | Pass |
| DOD-19 | `Feature2DefinitionOfDoneTest#batchReservesDistinctPartsAtomicallyAndTracksItemLifecycles` | Pass |
| DOD-20 | `Feature2DefinitionOfDoneTest#batchReservesDistinctPartsAtomicallyAndTracksItemLifecycles` | Pass |
| Metric-01 | `Feature2DefinitionOfDoneTest#insufficientAndZeroStockDoNotCreateReservationsOrBackorders` | Pass |
| Metric-02 | `Feature2DefinitionOfDoneTest#requestIdsDistinguishRetriesFromNewAndChangedRequests`; `#retriesReturnOriginalAndCurrentStatusAfterReleaseAndExpiry` | Pass |
| Contract-01 | MCP `DoD 4 and 5: stock and reservation requests preserve data and backend retry/status/errors`; invalid-input and timeout cases in the MCP DoD 6 tests; live Spring-backend test | Pass against the loopback fake backend and the disposable live backend. |
| Integration-01 | `Feature2DefinitionOfDoneTest#scheduledJobCanCheckStockReserveAndPassCriticConfirmation` | Pass in-process; uses the booking service, seeded store, and deterministic critic. |

These are mappings to the current repository spec and tests, not to the
classroom handout's absent EC-1…EC-10. The full scope correction and test
strategy are in [test-plan.md](./test-plan.md).

## Validation commands and outcomes

- Backend: `mvn -f backend/pom.xml test` — **40 passed, 0 failed, 0 errors,
  0 skipped**.
- Frontend: `node --test frontend/test/feature-2-screen.test.cjs` — **1
  passed**.
- MCP build: `npm --prefix dispatcher-mcp run build` — **succeeded**.
- MCP tests: `node --test dispatcher-mcp/test/feature-4.test.mjs` — **8
  passed, 0 failed, 1 skipped** in the fake-backend-only run.
- MCP live test: `B3_LIVE_BACKEND_URL=http://127.0.0.1:18080 node --test
  dispatcher-mcp/test/feature-4.test.mjs` — **9 passed, 0 failed, 0 skipped**.

The backend suite was rerun after implementation of the batch API and its
regression tests. Maven 3.9.9 ran with the available Java 17 runtime; the
temporary Maven download was not added to the repository. GitHub Actions run
[46929378971](https://github.com/chandan432/ServiceForge/actions/runs/46929378971)
passed after the frontend lockfile was added.

## Remaining evidence limits

- The frontend test is not a browser-rendering or end-to-end test.
- Actual learner active minutes were not stopwatch-tracked; see
  [time-log.md](./time-log.md). Do not present an estimate as measured time.
- Review the mappings and be prepared to explain the booking-to-confirmation
  test and why job notes remain data before submitting this homework.
