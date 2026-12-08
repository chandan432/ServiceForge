## 1. Requirements verification

This review is not the native Copilot review-agent run. It is a Claude Code session that followed the Copilot review-agent definition as plain markdown.

**Requirements source:** `pipeline/features/feature-5-low-stock-parts-query.md`. This is the learner-approved repository spec, used instead of Jira, and no Jira fetch was made. Base revision is 3eeb39c and head is 3eeb39c+worktree. `approval-evidence.md` records human spec approval and design approval by Chandan Singh, with the contract reported unchanged since approval. I could not recompute the SHA-256 hashes, so I am relying on the recorded statement.

**Method.** I read the checklist, the spec's `## Review profile`, `AGENTS.md` and `pipeline/orchestration.md`. I also read the design, the decision log, `pipeline/rules/no-overlap-booking.md`, the QA summary, the MCP acceptance file, the dependency audit, the hook attestation and the diff. I inspected `ReservationService.java` and `ReservationController.java` directly. I did not rerun the tests. A live read of `get_part_stock` for BELT-01 returned 4. That fits the MCP acceptance run's recorded 5→4 reservation on the live backend, so it is not a seed-value regression.

- **AC-1 — Pass.** Each Definition-of-Done (DoD) item has an implementation path and a mapped test. The shared implementation is `ReservationService.belowThreshold` and `parseThreshold` (`ReservationService.java` lines 52–69) plus the `ReservationController` mapping `GET /api/parts/below-threshold`. The tests are in `backend/src/test/java/com/serviceforge/controller/Feature5LowStockDefinitionOfDoneTest.java`. QA reports 55 backend tests with 0 failures, and the Node frontend and MCP suites exit 0 (`qa/qa-summary.md`).
  - DOD-01, seeded threshold 6 gives BELT-01 and VALVE-01 sorted with exact fields: `seededCatalogueBelowSixReturnsBeltAndValveSortedWithExactFields`.
  - DOD-02, strict `<` (`availableQuantity() < threshold`, line 57): `comparisonIsStrict`.
  - DOD-03, threshold 0 and a threshold no part is below return `[]`: `thresholdZeroAndThresholdNoPartIsBelowReturnEmptyArray`.
  - DOD-04, zero-stock part listed when threshold > 0: `zeroQuantityPartIsListedWhenThresholdPositive`.
  - DOD-05, reserve 6 lists FILTER-01 at 4, and release removes it: `reservationReducesAndReleaseRestoresListing`.
  - DOD-06, expiry restores stock once after a hold passes 15 minutes, via `expireDue` (`ReservationService.java` lines 252–268): `expiredHoldRestoresQuantityOnceOnNextQuery`.
  - DOD-07, missing, blank, non-numeric, decimal or negative threshold gives 400 naming `threshold` and changes no state: `missingBlankNonNumericDecimalOrNegativeThresholdIsBadRequestNamingParameter`.
  - DOD-08, a threshold above the int range gives 400, not 500: `thresholdAboveIntegerRangeIsBadRequestNotServerError`.
  - DOD-09, repeated queries are identical and have no side effects: `repeatedQueriesAreIdenticalAndHaveNoSideEffects`.
  - DOD-10, `availableQuantity` equals the value from `GET /api/parts/{sku}`: `quantitiesEqualSingleSkuEndpointAtSameMoment`.
  - DOD-11, concurrent queries during concurrent reservations never see a negative or inconsistent figure: `concurrentQueriesDuringConcurrentReservationsNeverSeeNegativeOrInconsistentStock`.
  - DOD-12, the literal path does not shadow `{sku}`, and an unknown SKU still returns 404: `literalPathDoesNotShadowSingleSkuLookup`.
  - DOD-13, POST, PUT, PATCH and DELETE return 405 and change nothing; only a GET mapping was added: `onlyGetIsAllowedAndOtherMethodsChangeNothing`.
  - DOD-14, existing responses unchanged. The diff is additive only. The targeted test is `existingResponsesUnchanged`. The Feature 1–4 regression claim rests on the QA full-suite result, which I did not rerun.
  - DOD-15, no frontend, MCP, database, reservation or scheduling change, and no buffer used for stock. The diff touches only the controller, the service, a test, and the pipeline docs. The test is `noBufferOrSchedulingCodeUsedForStock`, which does a brittle source-string check for "45".
- **AC-2 — Pass.** `parseThreshold` runs before `synchronized (store)` (lines 53–54), so an invalid value touches no state. `expireDue` builds new maps and does a single `publishInventory`, flipping the hold to EXPIRED and restoring stock in the same publish (lines 252–268). A repeated pass finds no HELD hold that is due, so stock is restored once. The filter and sort run on the already-expired snapshot and write nothing. The DOD-07 test asserts `assertSame` on the store state after the invalid requests.
- **AC-3 — Pass.** The query creates no request ID and no idempotency record. `repeatedQueriesAreIdenticalAndHaveNoSideEffects` runs 50 repeats and asserts the state is equal, with 1 request, 1 reservation and no batch requests. The DOD-06 test also queries twice after expiry.

## 2. Quality audit

- **Q-1 — Pass.** The change is one read endpoint, one service method and one parser. There is no unrelated feature and no failure-as-success path. `belowThreshold` duplicates the lock, expire and sort shape of `catalogue()`, but it reuses the same availability source and adds only the filter, so I found no inconsistent rule.
- **Q-2 — Pass.** `belowThreshold` returns `Part` values, which `expireDue` constructs as `new Part(sku, name, qty)`, so `Part` is an immutable record. The stream result is a new immutable list, so a caller cannot mutate stored stock, reservations or requests through the response. The spec profile prefers copies or DTOs. The design explicitly accepts the immutable record, and the human approved that design.
- **Q-3 — Pass.** Errors are `threshold is required`, `threshold must be a whole number of 0 or more` and `threshold is too large` (lines 63–68). They name the parameter and do not echo raw input or credentials. The tests cover seven invalid values, the no-parameter case and three overflow values, not just the first. A batch-item failure path does not apply to a single-parameter read.

## 3. Security review

- **S-1 — Needs Human Decision.** `review/hook-evidence.md` is a runner-generated attestation. It says 20 agent writes, 0 blocked, and each final-diff file replayed byte-identically with a "no-objection" hook decision. The checklist requires the native-host transcript plus recorded pre-write results, and says a pre-write no-objection alone does not satisfy it. The `ba`, `design`, `developer` and `tester` transcript files it names (`attempt-*-events.jsonl`) were not supplied to me. The attestation also lists `pipeline/qa/feature-5-dod-map.md` as being in the final diff, but that file is not in `application.diff`. A human must confirm the transcripts and the diff scope. The attestation itself says the hook log is not tamper-proof.
- **S-2 — Pass.** `threshold` comes from the query string only. It is parsed against `[0-9]{1,10}` and is never executed, logged or echoed. No job notes, tool output or memory content reach the code path.
- **S-3 — Pass.**
  - **Parsing:** the threshold is bounded and non-negative, with ASCII digits only. A decimal, a sign, an exponent or whitespace gives 400. Values that fit 10 digits but overflow `int` are caught by `NumberFormatException` and also give 400, not 500.
  - **Injection:** none is possible, because the value is only an int filter.
  - **Locking:** availability is read under `synchronized (store)` after `expireDue`, the same lock as reservations, so concurrent reservations cannot produce a torn or negative figure. DOD-11 exercises this.
  - **Authorization:** the endpoint is read-only and authorizes nothing.
- **S-4 — Needs Human Decision.** The mock identity is untouched and the new endpoint is read-only with no caller identity (spec A6), so the training-only model is unchanged. However, `dependency-audit/audit-summary.md` reports runtime high findings: four Angular packages in the frontend and `zod` in dispatcher-mcp. It states that `pipeline/risk-acceptance.md` does not exist and the findings are untriaged. The checklist requires triage or human risk acceptance before shipping. This diff does not touch those dependencies, but no acceptance is recorded.

## 4. Compliance

- **C-1 — Pass.** The only rule file is `pipeline/rules/no-overlap-booking.md`. The diff touches no scheduling, booking or `TRAVEL_BUFFER_MINUTES` code. The reviewed source does not reference the buffer, and QA reports the Feature 1 regression suite green.
- **C-2 — Pass.** The change adds no database or external service. The controller already uses constructor injection and the diff adds no field injection. No Angular file is changed, so no HTTP call is added to a component.
- **C-3 — Pass.** The requirements source is the approved repository spec at base 3eeb39c, head 3eeb39c+worktree, with human approval recorded in `approval-evidence.md`. This report makes no Jira claim.

## 5. Design alignment

- **D-1 — Pass.** `pipeline/design/feature-5-design.md`, `pipeline/decisions/feature-5-decisions.md`, the spec and the code agree on the core decisions:
  - the literal path `/api/parts/below-threshold`;
  - strict `<`;
  - a required threshold ≥ 0;
  - sort by SKU ascending;
  - validation before the lock;
  - the same `synchronized (store)` / `expireDue` / `parts()` path as `catalogue()`, with no second stock store;
  - no travel buffer.

  One minor variation: the design wrote `belowThreshold(int)`, while the code takes a `String` and parses it inside the service. The design explicitly allowed parsing in the controller or the service.
- **D-2 — Pass.** `GET /api/parts` and `GET /api/parts/{sku}` are unchanged. The controller's existing exception handlers are unchanged, and the diff has no frontend, `dispatcher-mcp` or reservation-endpoint changes. No alerts, backorders or UI scope were introduced. The MCP acceptance JSON shows 9 of 9 checks passed. Those checks exercise the existing three tools and not the new endpoint.
- **D-3 — Needs Human Decision.** The following limitations and drifts are explicit, and the first two remain unresolved:
  - (a) The hook evidence is not independently confirmed, as in S-1, and its file list does not match the diff.
  - (b) The dependency findings have no recorded risk acceptance, as in S-4.
  - (c) The spec file still says "Status: draft, not yet human-reviewed" and "Tests: <filled in by the tester agent>", while the approval record says the spec was approved. The runner notes that the approval record is the authority. The spec was not edited to match, because the spec never changes to make code pass.
  - (d) Spec assumptions A1–A4 and open questions Q1–Q3 (separate path, strict versus inclusive, a cap) were approved as written.
  - (e) The review was done in a Claude Code session, not the native Copilot review agent.

  Because (a) and (b) are not resolved, I am not marking this item Pass.

**Verdict: No-Ship.** The implementation and tests satisfy the spec, the profile and the DoD, and I found no code defects. S-1 (native hook transcripts not independently confirmed, with the attested file list differing from the diff), S-4 and D-3 (no human risk acceptance for the untriaged runtime dependency findings) remain Needs Human Decision. Under the checklist any unresolved Needs Human Decision means No-Ship. This applies to the training baseline and the C2 control demonstration, and it is not a production-release approval. A human should confirm the hook transcripts and record a risk acceptance or triage for the dependency findings, then re-run the review.
