# Feature 2: Implementation Plan

**Status:** Proposed plan only. Estimates are rough; no code or tests are
claimed as completed. Human approval of the [ADR](architecture-adr.md) is
required before implementation.

| Task ID / task | Owner | Depends on | Output | Estimate | Done check |
|---|---|---|---|---|---|
| T-01 / Review requirements and design | Human + Requirements and Design agents | None | Reviewed spec, aligned decisions, approved ADR | 30 min | Proposed lifecycle, critic behavior, request scope and mock release permissions are reflected in the spec; retry status after expiry or release is resolved; human approves design. |
| T-02 / Add in-memory data | Build agent | T-01 | Part, reservation, request-ID records and seeded stock | 45 min | Records hold job, part, quantity, owner, request ID, creation time, expiry timestamp and status; Feature 1 models remain compatible. |
| T-03 / Add protected backend actions **(highest risk)** | Build agent | T-02 | Availability, atomic reserve, expiry, confirm/critic and mock-authorized release | 90 min | Last-unit race has one success; retry creates no duplicate; expiry and repeated release restore stock once; unauthorized release changes nothing; repeat confirmation returns its result; critic failure never finalizes. |
| T-04 / Add user flow | Build agent | T-03 | Angular availability and reserve/confirm/release screen via a service | 60 min | User can see availability and action results; no stock displays an unavailable message. |
| T-05 / Verify rules and handoff | Test agent + human | T-03, T-04 | Tests and results against the approved spec | 60 min | Verify expiry boundary and expiry/confirm race, authorized and unauthorized release, repeated confirmation, critic rejection/unavailability, confirmation after release/expiry, no-stock, notes, concurrent and retry cases including status after release/expiry; Feature 1 tests still pass. Human reviews results before delivery. |

T-03 is highest risk because stock, retries, confirmation, expiry, and release
must remain correct when requests overlap. If tests fail, return the relevant
findings to the Build agent; do not weaken the requirements to make tests pass.

## Approved batch-reservation addendum

The learner approved an additive backend-only batch endpoint for the C1
handout's partial-failure case. Preserve the existing single-part API. A batch
contains one or more distinct SKU/quantity items for one scheduled job and one
request ID. It is all-or-nothing: validate and prepare all changes under the
shared lock, then publish once. Any invalid, unknown, or insufficient item
leaves stock, reservations, and idempotency records unchanged. A successful
batch creates independent reservations that can be confirmed or released
separately. Duplicate SKUs and request-ID reuse across single/batch endpoints
are rejected. This backend extension does not add multi-part UI behavior.
