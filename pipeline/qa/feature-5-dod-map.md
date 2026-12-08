# Feature 5 — Definition of Done to test map

All tests are in `backend/src/test/java/com/serviceforge/controller/Feature5LowStockDefinitionOfDoneTest.java`. Items are numbered in the spec's Definition of Done order. Tests were written but not run by the tester; the orchestrator runs them.

| ID | Test | Notes |
|---|---|---|
| DOD-01 | `Feature5LowStockDefinitionOfDoneTest#seededCatalogueBelowSixReturnsBeltAndValveSortedWithExactFields` | Threshold 6 returns `BELT-01` then `VALVE-01`. Each item has exactly `sku`, `name` and `availableQuantity`. |
| DOD-02 | `Feature5LowStockDefinitionOfDoneTest#comparisonIsStrict` | Threshold 5 lists only `VALVE-01`. Threshold 11 lists all three. |
| DOD-03 | `Feature5LowStockDefinitionOfDoneTest#thresholdZeroAndThresholdNoPartIsBelowReturnEmptyArray` | Threshold 0 returns `200` and `[]`, including after `FILTER-01` is drained. With seeded stock, 0 is the only threshold that no part is below, because `VALVE-01` is at 0. |
| DOD-04 | `Feature5LowStockDefinitionOfDoneTest#zeroQuantityPartIsListedWhenThresholdPositive` | Threshold 1 lists `VALVE-01` with quantity 0. |
| DOD-05 | `Feature5LowStockDefinitionOfDoneTest#reservationReducesAndReleaseRestoresListing` | Reserving 6 of `FILTER-01` makes it appear with quantity 4. Releasing the reservation removes it. |
| DOD-06 | `Feature5LowStockDefinitionOfDoneTest#expiredHoldRestoresQuantityOnceOnNextQuery` | Controls time as Feature 2's tests do, by moving the hold's `expiresAt` (no clock mocking). The hold is listed while live. Once due, the next query restores it, and repeated queries leave quantity at 10, not 16. The reservation status is `EXPIRED`. |
| DOD-07 | `Feature5LowStockDefinitionOfDoneTest#missingBlankNonNumericDecimalOrNegativeThresholdIsBadRequestNamingParameter` | Missing, blank, whitespace, `abc`, `1.5`, `-1`, `1e3` and `5 6` all return `400`. The `ApiError` message contains "threshold". Inventory state is unchanged. |
| DOD-08 | `Feature5LowStockDefinitionOfDoneTest#thresholdAboveIntegerRangeIsBadRequestNotServerError` | `2147483648`, an 11-digit value and a 23-digit value return `400` with a message. `2147483647` returns `200`. |
| DOD-09 | `Feature5LowStockDefinitionOfDoneTest#repeatedQueriesAreIdenticalAndHaveNoSideEffects` | 51 identical queries return identical bodies. The `InventoryState` is equal before and after. No reservation is created and no idempotency entry is recorded. |
| DOD-10 | `Feature5LowStockDefinitionOfDoneTest#quantitiesEqualSingleSkuEndpointAtSameMoment` | Every part from the below-threshold query matches `GET /api/parts/{sku}`, with a hold in place. |
| DOD-11 | `Feature5LowStockDefinitionOfDoneTest#concurrentQueriesDuringConcurrentReservationsNeverSeeNegativeOrInconsistentStock` | 12 concurrent reservations run against 3 reader threads, 100 queries each. Every quantity is between 0 and 10. The final quantity is 0. Exactly 10 reservations exist. |
| DOD-12 | `Feature5LowStockDefinitionOfDoneTest#literalPathDoesNotShadowSingleSkuLookup` | `GET /api/parts/FILTER-01` returns the part. An unknown SKU returns `404` with `ApiError`. |
| DOD-13 | `Feature5LowStockDefinitionOfDoneTest#onlyGetIsAllowedAndOtherMethodsChangeNothing` | POST, PUT, PATCH and DELETE return `405`. Inventory state is unchanged. |
| DOD-14 | `Feature5LowStockDefinitionOfDoneTest#existingResponsesUnchanged` | Partial coverage only (regression item). It checks that the `GET /api/parts` shape and `POST /api/parts` `405` are unchanged. The existing Feature 1–4 suites must be run by the orchestrator. See the limits below. |
| DOD-15 | `Feature5LowStockDefinitionOfDoneTest#noBufferOrSchedulingCodeUsedForStock` | Partial coverage only. It scans `ReservationService` and `ReservationController` source for the travel buffer, `TechnicianAvailabilityService` and the literal `45`. The "no frontend, MCP, database, reservation or scheduling code is changed" clause is a diff property. See the limits below. |

## Limits the tester could not close with JUnit

- **DOD-14, regression clause:** "Existing Feature 1–4 regression tests pass unchanged" is checked by running the existing suites (`Feature2*`, `Feature3*`, `Feature4*`, `JobControllerTest`, `TechnicianAvailabilityServiceTest`, and the Feature 4 MCP tests under `dispatcher-mcp`). No new test duplicates them. The orchestrator must run the full backend suite and the MCP tests, and confirm no pre-existing test file was edited.
- **DOD-15, "no frontend, MCP, database, reservation or scheduling code is changed":** this is a diff property. JUnit cannot verify it. The source scan above only partly covers it. Review should confirm it with `git diff --stat` against the base branch.
- **DOD-15 caveat:** the spec says reservation code is not changed, but the feature adds `belowThreshold` to `ReservationService` and `ReservationController`. This reads as "no reservation behaviour changes". The existing Feature 2 tests cover that behaviour.
- **DOD-11:** the test is probabilistic for the interleaving. A pass shows no violation was observed. It does not prove there are none.
