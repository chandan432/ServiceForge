# Feature 5 — Low-Stock Parts Query: Design

**Status:** Proposed design for human approval. No code or tests are claimed.
**Input:** [Feature 5 spec](../features/feature-5-low-stock-parts-query.md); decisions in `pipeline/decisions/feature-1..4-decisions.md`; rule `pipeline/rules/no-overlap-booking.md`; `build-code-skill`. The data model does not change, so `migration-safety-skill` is not needed.

## ADR

**Context:** A dispatcher needs to see which parts have fewer units available than a threshold they supply (spec "In scope"). The endpoint is read-only. The only state change a call may cause is the lazy expiry of due holds (spec A5). Expiry must run under the `MockDataStore` lock, and available quantity must be read after expiry (Feature 2 "Local operation"). The existing `GET /api/parts` and `GET /api/parts/{sku}` contracts, reservations, scheduling and the 45-minute buffer must not change (spec "Out of scope"; Feature 1 decision; memory `mem-7eef0e3dbfa6`). The no-overlap rule is not touched. Nothing here reads or writes jobs or bookings.

**Decision:**
- **UI:** No change. The Angular screen, the MCP server and its tools are out of scope (spec "Out of scope", D-2).
- **Backend, controller:** Add `GET /api/parts/below-threshold` to `ReservationController`. It is a literal path, so it takes precedence over `GET /api/parts/{sku}`, which stays unchanged. Only `GET` is mapped, so other methods get `405` (DoD). The `threshold` query parameter is received as a raw string. The controller or service parses it before any lock or store access. The rules are:
  - The value is required and must be an integer with no decimals and no blank or non-numeric text.
  - It must be ≥ 0 and must fit in `int`.
  - Any violation throws the existing 400 `ApiError` ("Local API contract") with a message that names `threshold`. This includes overflow, which never reaches a 500.
  - The response is `200 ResponseEntity` with a `List<Part>`.
- **Backend, service:** Add `ReservationService.belowThreshold(int)`. It reuses the existing `synchronized (store)` / `expireDue(Instant.now())` / `store.inventory().parts()` path used by `catalogue()`. Within that single critical section it filters `availableQuantity() < threshold` (strict, A1; zero stock included when threshold > 0, A3) and sorts by SKU ascending (A4). Values are emitted as `{sku, name, availableQuantity}`. Threshold 0 yields `[]` naturally. The availability figure is therefore the same one `GET /api/parts` and `GET /api/parts/{sku}` return (D-1).
- **Data store:** No new field, class, collection or seed value. No idempotency record is written, and there is no request ID for this read (AC-3). `MockDataStore` and `InventoryState` are unchanged. `Part` is an immutable record, so returning those values (or a copied list) leaves a caller unable to mutate store content (Q-2). The design does not add a new DTO unless the developer finds `Part` serializes extra fields; the spec requires only the same field names as `GET /api/parts`.
- **Atomicity:** The query publishes nothing itself. Expiry already follows prepare-then-publish under the lock (Feature 2 ADR). Filtering and sorting run on the already expired, consistent snapshot while the lock is held. Concurrent reservations therefore cannot produce a torn or negative figure (S-3).
- **Duplicate requests:** The query is naturally idempotent. A repeat with no intervening writes returns an identical result. Expired holds restore stock once, because expiry changes a hold's status in the same publish as the stock restoration. A second pass finds nothing due. No idempotency entry is created.
- **Partial failure:** Validation happens first and touches no state. If expiry or filtering throws inside the lock, the previously published state remains, because the single-assignment publish was never reached. Only a successful pass publishes the expiry changes. The failure then surfaces as an error, not as partial data.

**Reason:** A dedicated read-only path `/api/parts/below-threshold` was chosen over adding `?threshold=` to `GET /api/parts`. The alternative has a smaller surface, but it would change a response contract that the spec, D-2 and the Feature 2 "Local API contract" say must stay unchanged, and it would add a conditional to a tested endpoint. The separate endpoint isolates the new behaviour and keeps the Feature 1–4 regression tests unchanged. Reusing the service's lock and expiry path avoids a second stock calculation (D-1). Parsing the string by hand is chosen over declaring `@RequestParam int threshold`, because framework type-mismatch handling might not yield an `ApiError` that names the parameter. This is the developer's call to confirm (see Open questions). It follows the build-code-skill rule that bad input is 400 with an `ApiError` body.

**Impact:** The main risk is an invalid threshold or an expiry failure leaving state half-changed, or a literal-path / `{sku}` mismatch breaking an existing read (AC-2, D-2). Handling:
- Validate before locking.
- Reuse the tested `expireDue` unchanged.
- Add a test that `GET /api/parts/FILTER-01` and an unknown SKU (`404`) still behave as before.
- Add a test that repeated queries and a controlled-time expiry restore stock once.
- Add a test that invalid thresholds change no stock, reservation or request record.

The shared lock serializes this read with reservation work, which is acceptable for a single instance and is not suitable for multi-instance use (Feature 2 "Deployment").

## Plan

Highest-risk task: T-02.

| Task ID | Owner | Depends on | Output | Done check |
|---|---|---|---|---|
| T-01 | Human + design agent | None | Approved design with Open questions answered or accepted (spec Q1–Q3, A1–A6) | The human approves the path, strict `<`, the required threshold ≥ 0 and the sort order, or records changes in the spec. |
| T-02 | Developer agent | T-01 | **Highest risk.** `ReservationService.belowThreshold` plus threshold parsing and validation, run under the shared store lock after `expireDue` | Strict `<`, SKU sort and zero-stock inclusion are correct. Invalid, overflow and negative thresholds throw a 400 `ApiError` naming `threshold` before any lock is taken. The `availableQuantity` figure matches `availability(sku)`. No state is written other than expiry. |
| T-03 | Developer agent | T-02 | `GET /api/parts/below-threshold` in `ReservationController`, returning `ResponseEntity` | The literal path resolves ahead of `{sku}`. A non-GET method returns `405`. `GET /api/parts`, `GET /api/parts/{sku}` and reservation endpoints are unchanged. |
| T-04 | Tester agent | T-03 | Backend tests for every Definition of Done bullet, using controllable time as in Feature 2 | Covers seeded thresholds 0, 5, 6 and 11; reserve and release; expiry restored once; invalid input with no state change; repeat identical; matches `GET /api/parts/{sku}`; concurrent queries during reservations never go negative; `405`. |
| T-05 | Tester agent + human | T-04 | Full regression run and diff review | Feature 1–4 tests pass unchanged, including the 45-minute buffer and boundary tests and the MCP tests. The diff shows no frontend, MCP, `MockDataStore`, model, reservation or scheduling change, and no travel buffer used in stock logic. The human reviews before the PR. |

## Open questions

- **Q1–Q3 from the spec** are unresolved: separate path versus a parameter on `GET /api/parts`, strict versus inclusive `<`, and whether to cap the threshold. This design follows the spec's stated assumptions A1–A2 (no cap beyond the `int` range).
- **405 and error mapping:** The spec does not say whether the existing global handler maps unsupported-method errors to an `ApiError` body. The DoD requires only `405` and no state change. The developer should confirm the current behaviour and not change it.
- **Error message wording:** The spec says only that the message names `threshold`. The exact text is not specified.
- **Response type:** The spec says "copies or DTOs" (Q-2). `Part` is an immutable record. The design assumes it is acceptable to return it directly, and a new DTO is needed only if the human prefers one.
- **Logging:** The spec is silent on logging of rejected values. The design adds none.

Summary: Feature 5 adds one read-only `GET /api/parts/below-threshold` that validates the threshold first, then filters strictly and sorts under the existing store lock after lazy expiry.
It changes no UI, MCP, data-store or reservation code, and the five-task plan marks T-02 (validated locked query) as highest risk.
