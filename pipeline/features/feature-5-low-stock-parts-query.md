# Feature 5 — Low-Stock Parts Query

| Field | Value |
|---|---|
| **Status** | Candidate-built / in progress — draft spec, not yet human-reviewed; assumptions below need confirmation at the spec-approval gate |
| **One-line intent** | Let a dispatcher list parts whose available quantity is below a threshold they supply, through a read-only backend endpoint. |
| **Depends on** | Feature 2 decisions **"Local API contract"** (the catalogue exposes `sku`, `name` and `availableQuantity`; errors use `ApiError`-style `{"message":"..."}` with 400 for invalid input) and **"Local operation"** (expiry is lazy, under the `MockDataStore` lock, so available quantity must be read after due holds are expired) in `pipeline/decisions/feature-2-decisions.md`. It also respects Feature 1's **"standard travel buffer per job is 45 minutes"** decision in `pipeline/decisions/feature-1-decisions.md` only by not touching it: travel time is never used as stock quantity. |
| **In scope** | **User story:** As a dispatcher, I can supply a threshold and see which parts have fewer units available than that threshold, so I can see what is running short.<br><br>Add one read-only backend endpoint, **`GET /api/parts/below-threshold?threshold=<n>`** (assumption: this literal path is chosen so the existing `GET /api/parts` and `GET /api/parts/{sku}` contracts stay unchanged; confirm the path). It returns `200` with a JSON array of `{sku, name, availableQuantity}` using the same field names and the same availability figure as `GET /api/parts`.<br><br>**Assumptions for review (not confirmed business rules):** (A1) "below" is strict: a part is listed only when `availableQuantity < threshold`; a part exactly at the threshold is not listed. (A2) `threshold` is required and must be a whole number ≥ 0; a threshold of 0 returns an empty array. (A3) Parts with zero available quantity are included whenever threshold > 0. (A4) Results are sorted by SKU ascending, with no pagination. (A5) "Available quantity" is the live figure after due holds are lazily expired under the shared store lock, exactly as `GET /api/parts` computes it. That expiry bookkeeping is the only state change a call may cause. (A6) The caller identity is not checked; the mock-user model is unchanged.<br><br>**Edge cases:** no matching parts returns `200` with `[]`; a very large threshold lists every part; the threshold is read from the query string only, never from a body or from job notes. |
| **Out of scope** | Low-stock **alerts**, notifications, subscriptions, persisted or default thresholds and per-part reorder points; purchasing, replenishment, backorders and stock adjustment; any create, reserve, confirm, release or expiry-configuration change; any change to `POST /api/reservations`, `POST /api/reservations/batch` or reservation lifecycle; any change to `GET /api/parts` or `GET /api/parts/{sku}` response shapes; new part fields such as `quantityOnHand`; the Angular screen, the MCP server (`dispatcher-mcp`) and any new MCP tool or resource; pagination, filtering by name, or search; scheduling, jobs, technicians and the 45-minute travel buffer; database or external service. |
| **Definition of Done** | See the `## Definition of Done` section below. |

## Definition of Done

- With the seeded catalogue (`FILTER-01` 10, `BELT-01` 5, `VALVE-01` 0) and no holds, `GET /api/parts/below-threshold?threshold=6` returns `200` with exactly `BELT-01` and `VALVE-01`, sorted by SKU, each as `{sku, name, availableQuantity}`.
- The comparison is strict: with `threshold=5`, `BELT-01` (5) is not listed and `VALVE-01` (0) is; with `threshold=11`, all three are listed.
- `threshold=0` returns `200` and `[]`; a threshold no part is below returns `200` and `[]`.
- A part with zero available quantity is listed when threshold > 0.
- After a successful reservation reduces `FILTER-01` from 10 to 4 (for example, reserve 6), `threshold=5` lists `FILTER-01` with `availableQuantity` 4; after the reservation is released, it is no longer listed.
- After a hold passes its 15-minute expiry, the next query reports the restored quantity, and stock is restored once only (verified with controllable time, as in Feature 2's tests).
- A missing, blank, non-numeric, decimal or negative `threshold` returns `400` with an `ApiError` body that names the parameter, and no stock, reservation or request record changes.
- A threshold above the integer range returns `400` with an `ApiError` body, not `500`.
- Repeating the same query with no intervening writes returns identical results. Calling it many times creates no reservation, changes no `availableQuantity` and records no idempotency entry.
- For every part, the `availableQuantity` returned equals the value from `GET /api/parts/{sku}` at the same moment.
- Concurrent queries during concurrent reservations never return a negative `availableQuantity` or an inconsistent stock figure.
- A SKU-like value `below-threshold` does not shadow or break `GET /api/parts/{sku}`: `GET /api/parts/FILTER-01` still returns that part, and unknown SKUs still return `404` with `ApiError`.
- The endpoint is `GET` only; `POST`, `PUT`, `PATCH` and `DELETE` on the same path are rejected (`405`) and change nothing.
- Existing Feature 1–4 regression tests pass unchanged, including the 45-minute buffer and boundary tests, Feature 2's single and batch reservation tests, and Feature 4's MCP tests; no existing response field or status code changes.
- No frontend, MCP, database, reservation or scheduling code is changed, and no travel-buffer value is used in any stock calculation.

**Success metrics:** 100% of seeded and held-stock scenarios above return the expected SKU set; zero state changes (other than lazy expiry) per call; zero `5xx` responses on invalid thresholds.

**Open questions for human review:** (Q1) Should the endpoint instead be a query parameter on `GET /api/parts`? It would be a smaller surface but changes an existing contract. (Q2) Should "below" be inclusive (`<=`)? (Q3) Should the maximum threshold be capped?

## Review profile

- **AC-2:** The highest-risk failure path is an invalid threshold, or a failure while lazily expiring holds, leaving state half-changed. Inspect that threshold validation happens before any lock or state access, and that expiry restores stock exactly once under the shared `MockDataStore` lock. A rejected or failed query must publish no stock, reservation or request-record change.
- **AC-3:** The repeat behaviour is that the same query repeated, with no intervening writes, returns identical results with no side effects and no double stock restoration on repeated expiry processing. There is no request ID or idempotency record for this read; none must be created.
- **Q-2:** The endpoint must return copies or DTOs, not live `Part` objects from the store. A caller must not be able to mutate stock, reservations or stored request content through the response, and the query must not alter existing records.
- **S-3:** Check that `threshold` is parsed as a bounded non-negative integer, with type mismatches and overflow returning 400 rather than 500. The endpoint takes no free-text input that reaches a query, shell or log unescaped. Availability must be read under the shared store lock so concurrent reservations cannot produce a torn or negative figure. The endpoint does not authorize writes.
- **D-1:** Check that the spec and implementation agree on: strict `<` comparison, required threshold ≥ 0, results sorted by SKU, live availability after lazy expiry (Feature 2 "Local operation"), the literal path `/api/parts/below-threshold`, and no use of the 45-minute travel buffer as stock. Also check that the same availability source as `GET /api/parts` is reused, with no second stock store or duplicate calculation.
- **D-2:** `GET /api/parts`, `GET /api/parts/{sku}` (including 404 for unknown SKUs), the single and batch reservation endpoints, job reservation reads, the Angular parts screen, and the three MCP tools, two resources and one prompt must remain unchanged. No alerts, backorders, replenishment, UI or MCP scope may be introduced.

## Artifacts this feature touches

- `backend/src/main/java/com/serviceforge/controller/ReservationController.java` — added `GET /api/parts/below-threshold` (literal path, read-only).
- `backend/src/main/java/com/serviceforge/service/ReservationService.java` — added `belowThreshold` and private `parseThreshold` (validation before the lock; filter and sort under the store lock after `expireDue`).
- `pipeline/decisions/feature-5-decisions.md` — implementation decisions.
- Tests: <filled in by the tester agent>
