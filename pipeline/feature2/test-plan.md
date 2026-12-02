# C1 Test Plan — Parts Reservation

**Source of truth:** the current committed [Feature 2 Definition of Done](../features/feature-2-parts-reservation.md), implementation decisions, and the actual code in this checkout. This repo-only exercise does not have the Jira story mentioned in the live-session slides.

## Scope corrections before testing

The classroom handout describes five stories, EC-1 through EC-10, a class
`PartsReservationService`, a stock-tool dependency in the application, and an
unfixed Feature 1 overlap bug. Those are not the current repository contract:

- The committed Feature 2 spec has four user stories and twenty Definition
  of Done bullets after the approved batch reservation addition, not the
  handout's numbered AC/EC set. The test IDs below identify those actual
  bullets; no missing ECs are invented.
- The implementation is `ReservationService`, backed by `MockDataStore`.
  Application stock is local in-memory data. The separate MCP tool uses this
  REST API; it is not called by the Java reservation service.
- The Feature 1 overlap/buffer logic was fixed previously. Preserve its
  regression checks; do not reintroduce or patch the historical bug as part
  of this reservation test task.
- Job notes are kept as data and do not control the deterministic
  `ReservationCritic`. There is no separate job-notes hook or critic agent in
  this checkout. Test the actual service behavior rather than claiming those
  absent agents ran.
- A memory retrieval result is not injected into the Java service. The
  45-minute scheduling decision must remain independent of inventory logic;
  no fake memory-tool response is needed for this test.

## C1 handout-to-repository crosswalk

The handout contains assumptions about a different version of Feature 2. This
crosswalk makes each concrete mismatch and its test disposition explicit.
Where the handout names five stories and EC-1 through EC-10 but supplies no
criteria for each of those identifiers in this checkout, those identifiers
cannot be reconstructed safely. The committed Feature 2 spec remains the
testable source of truth.

| Handout expectation | Actual repository contract | Test / disposition |
|---|---|---|
| Five user stories and EC-1 through EC-10 | The current spec has four user stories and twenty DOD items after the approved batch-reservation addendum. The handout does not provide the missing story/EC definitions as an authoritative spec in this checkout. | Map to DOD-01 through DOD-20 below; do not invent criteria for absent IDs. |
| `PartsReservationService.java` calls a stock tool | The application service is `ReservationService` and reads the in-memory `MockDataStore`. The separate MCP adapter calls the backend REST API. | Backend service tests use seeded `MockDataStore`; MCP contract tests use a loopback fake backend. These are separate boundaries. |
| EC-6: simultaneous requests compete for the last unit | Explicitly required by DOD-08. | `Feature2DefinitionOfDoneTest#simultaneousLastUnitRequestsHaveExactlyOneWinner` — covered and passed. |
| EC-9: rollback after a partial multi-part reservation failure | The learner has approved an additive backend-only batch API. A batch is all-or-nothing, creates independent reservations per SKU on success, rejects duplicate SKUs, and leaves state unchanged if any later item fails. | DOD-17 covers a valid first item followed by an insufficient/unknown later item and asserts unchanged stock, reservations, and batch request records. DOD-18–20 cover identity, retry, and lifecycle behavior. |
| Unknown part and stock lookup timeout | Unknown part is part of the backend's 404 contract. The backend has no external stock lookup to time out; the separate MCP adapter has bounded HTTP calls. | Unknown SKU: DOD-04/DOD-05 service and REST tests. MCP timeout/error behavior: `dispatcher-mcp/test/feature-4.test.mjs` DoD-6 contract tests. |
| Mock stock-tool result in backend tests | No stock tool is called by Java `ReservationService`. | Mock or seed the `MockDataStore` for backend tests; use the loopback HTTP fake only for MCP adapter tests. |
| Mock a memory-skill return containing the 45-minute fact | B2 memory is a separate local demonstration and is not injected into the reservation service. | DOD-16 verifies the reservation service remains independent of scheduling buffer logic; do not simulate a memory result that production code does not consume. |
| Feature 1 overlap bug is still present | The historical bug was fixed in A2. The current rule and regression tests preserve interval-overlap and 45-minute-boundary behavior. | `Feature2DefinitionOfDoneTest#existingBookingOverlapAndFortyFiveMinuteBufferRemainUnchanged` and existing `TechnicianAvailabilityServiceTest` regression cases. Treat any regression as a Feature 1 defect, not as current Feature 2 behavior. |
| Job-notes guardrail file and critic agent already exist | This checkout has no separate job-notes injection-guardrail file or critic agent. `ReservationCritic` is deterministic application code; notes are data. | DOD-15 tests actual notes-as-data behavior and critic rejection; do not claim a missing guardrail hook or autonomous agent ran. |
| Feature 1 rejects an invalid/overlapping booking before the reservation flow | The reservation requires a scheduled job; Feature 1 scheduling is a separate service boundary. | DOD-04 covers unscheduled jobs; Integration-01 books a valid job before stock/reservation/critic checks. Existing booking tests cover booking rejection. |

## Acceptance-criteria mapping

| AC / Ref | Test Case | Category | Priority | Est. | Dependencies / Mocks |
|---|---|---|---|---|---|
| DOD-01: sufficient and exact stock | Reserve a partial quantity then the exact remaining quantity; assert HELD results and zero availability, never negative. | Correctness | High | M | Seeded `MockDataStore`; mocked critic |
| DOD-02: catalogue and per-job list use same store | Reserve, then read catalogue and job list; assert the same reduced stock and reservation appear. | Contract / integration | High | S | Seeded `MockDataStore`; mocked critic |
| DOD-03: positive shortfall and zero stock | Request more than positive stock and reserve a zero-stock part; assert quantities in error, no reservation, no request record, and no backorder. | Correctness | High | M | Seeded `MockDataStore`; mocked critic |
| DOD-04: input, resource, and job-state validation | Check null/malformed/blank/nonpositive inputs, unknown job/SKU, and non-SCHEDULED job. Assert expected 400/404/409 and unchanged stock. | Contract | High | M | Seeded `MockDataStore`; status mutation in fixture |
| DOD-05: REST error contract | Through MockMvc, assert bad input → 400 `ApiError`, unknown job/SKU → 404 `ApiError`, and insufficient stock → 409 `ApiError`. | Contract | High | M | Standalone MockMvc; no live server |
| DOD-06: request-ID semantics | Same ID/content creates once and returns the original; changed content with the same ID conflicts; same content with another ID creates a distinct reservation. | Correctness | High | M | Seeded `MockDataStore`; mocked critic |
| DOD-07: retry reports current status | Retry after release and after expiry; assert original HELD result plus current RELEASED/EXPIRED status and no duplicate stock change. | Correctness | High | M | Test fixture moves expiry time under store lock |
| DOD-08: competing last-unit requests | Synchronize two request threads competing for one remaining unit; assert exactly one succeeds, one conflicts, and stock is zero. | Concurrency | High | L | Seeded `MockDataStore`; latches; mocked critic |
| DOD-09: critic governs confirmation | Critic pass confirms; rejection and runtime-unavailable leave HELD; assert no premature finalization and expected conflict. | Correctness / safety | High | M | Mockito `ReservationCritic` |
| DOD-10: confirmation lifecycle | Reconfirming CONFIRMED returns current result without another critic call; confirmation after release/expiry conflicts; expiry crossing while critic runs does not confirm. | Correctness / concurrency | High | L | Mocked critic and clock; expiry fixture |
| DOD-11: release makes stock available once | Release HELD and CONFIRMED reservations; repeated release returns RELEASED without restoring stock twice. | Correctness | High | M | Seeded `MockDataStore`; mocked critic |
| DOD-12: mock release permissions | Owner, dispatcher, and admin can release; stranger receives 403 and stock/status remain unchanged. | Security / contract | High | M | Seeded `MockDataStore`; mocked critic |
| DOD-13: 15-minute lazy expiry | Assert 15-minute deadline and expiry before catalogue/availability, reserve, confirm, and release; boundary is expired and stock returns exactly once. | Correctness / boundary | High | L | Mocked static clock; controlled reservation timestamps |
| DOD-14: reservation screen | Exercise Angular component/service calls for stock, reserve, confirm, release, unavailable and critic-failure messages; check template bindings and app registration. | UI integration | Medium | M | Fake HttpClient observables; Node test; no browser/backend |
| DOD-15: notes cannot bypass rules | Submit adversarial instructions in notes with zero/insufficient stock, then with stock and critic rejection; assert notes remain data, no illegal hold or confirmation occurs. | Security / guardrail | High | M | Seeded `MockDataStore`; mocked and deterministic critic |
| DOD-16: scheduling remains separate | Create a scheduled job using Feature 1 booking, check/reserve stock, then critic-confirm. Separately ensure the reservation implementation source has no travel-buffer constant/service dependency. | Correctness / integration | High | M | Seeded `MockDataStore`; mocked critic; source-level invariant |
| DOD-17: batch reservation is all-or-nothing | Reserve multiple distinct SKUs atomically; failure on a later item leaves stock, reservations, and request records unchanged. | Correctness / atomicity | High | L | Seeded `MockDataStore`; REST MockMvc |
| DOD-18: batch identity validation | Duplicate SKUs and reuse of a request ID across single/batch endpoints are rejected without mutation. | Validation / correctness | High | M | Seeded `MockDataStore`; REST MockMvc |
| DOD-19: batch retry behavior | Matching retry returns each original reservation with current status and does not change stock; changed content or item order conflicts. | Correctness | High | M | Seeded `MockDataStore`; REST MockMvc |
| DOD-20: independent item lifecycle | Confirm or release one batch item and verify other items remain unchanged; retry reports each current status. | Correctness / lifecycle | High | M | Seeded `MockDataStore`; mocked critic |
| Metric-01: no insufficient-stock mutation | Covered by DOD-03; verify repeated failed requests do not create reservations or request-ID results. | Success metric | High | S | Seeded `MockDataStore` |
| Metric-02: no duplicate retry reservation | Covered by DOD-06/07; compare reservation count and available stock before/after retry. | Success metric | High | S | Seeded `MockDataStore` |
| Contract-01: live MCP stock tool | Existing MCP protocol test checks valid SKU, unknown SKU, timeout, malformed response, and no-backend-call invalid input. It exercises the separate MCP adapter, not `ReservationService`. | MCP contract | High | M | Loopback fake HTTP backend and real stdio MCP child |
| Integration-01: schedule → stock → reserve → critic | In-process backend test schedules a non-conflicting job, checks seeded stock, reserves, confirms through the critic, and checks remaining stock. | Integration | High | L | `MockDataStore`; mocked critic; `TechnicianAvailabilityService` |

### Explicitly not claimed

- The handout's EC-6 and EC-9 do not map one-to-one to the original approved
  requirements. EC-6 maps to DOD-08. The learner has now explicitly approved a
  batch-reservation addendum for EC-9; DOD-17 through DOD-20 test that expanded
  behavior.
- There is no external stock lookup timeout in the Java service. The MCP
  adapter's bounded timeout and unknown-outcome behavior are covered by
  `dispatcher-mcp/test/feature-4.test.mjs`.
- The existing backend uses in-memory store state rather than a mocked
  external stock tool. Mock the critic and fixture state where appropriate;
  do not pretend Spring calls the MCP stock tool.

## Risk outside this feature's scope

Feature 1's overlap bug is historical and has been fixed. Feature 2 relies on
the scheduled-job status, not on re-running calendar eligibility. The
integration case uses the booking service to create a valid scheduled job,
while the separate booking regression test preserves overlap and exact
45-minute-boundary behavior. A failure in Feature 1's booking implementation
would be reported against its own tests; this plan does not redesign booking.

## Priority and completion rule

High-priority safety, stock, retry, critic, release, concurrency, and
notes-bypass checks must pass before the screen is treated as verified. Each
actual Definition-of-Done bullet has a mapping above. The MCP contract is a
separate integration boundary and is reported separately from Java coverage.
Any failed or untested item stays a gap; do not mark the entire spec "passed"
based only on the aggregate test count.

See the [C1 validation report](./validation-report.md) for exact test names,
results, suite totals, and the remaining live-CI/browser evidence limits.
