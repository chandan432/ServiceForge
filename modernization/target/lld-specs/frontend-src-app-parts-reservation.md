# LLD: `frontend/src/app/parts-reservation`

Mode: Rewrite (routing table, total 15; compliance 1; framework gap 5; wave 7). Container: `Frontend SPA`. Task: T-22. Classification: design statements are [Target intention]; legacy facts carry a citation.

## Responsibilities

- Catalogue display and refresh (AC-4.3, AC-4.6), the single-part hold form (AC-5.8 to AC-5.10, AC-5.16), the job's hold list, confirm and release buttons (AC-6.3, AC-6.4). [Confirmed fact] Legacy: `frontend/src/app/parts-reservation/parts-reservation.component.ts:25-92`, `frontend/src/app/parts-reservation/parts-reservation.component.html:3-41`.
- The batch endpoint has no screen and none is added (F-5 purpose).

## API surface

```tsx
export function PartsReservation(): JSX.Element;   // no props
// state: parts: Part[]; reservations: Reservation[]; jobId: number|null; sku = ""; quantity = 1;
//        user = ""; requestId = ""; notes = ""; message = ""; error = ""; result: ReservationResult|null
```

Behaviour, with the legacy text verbatim:
- `refreshParts()`: `reservationApi.catalogue()`; on failure `showError`. Called on mount (AC-4.3).
- `loadReservations(clearError = true)`: if `jobId` falsy or <= 0, `error = "Enter a positive job ID."` and stop; else `forJob`; success sets the list and clears `error` only when `clearError`; failure empties the list and `showError`.
- `reserve()`: if `jobId` falsy, `sku` empty, `user.trim()` empty, `requestId.trim()` empty, or `quantity` falsy or < 1: `error = "Enter a job, part, positive quantity, user and request ID."`, no request. Otherwise POST `{jobId, sku, quantity, user, requestId, notes: notes || null}`. Success: `result`, `error = ""`, `message = "Original result: <status>; current status: <status>."`, `refreshParts()`, `loadReservations()`. Failure: `result = null`, `showError`, `refreshParts()`.
- `confirm(r)` and `release(r)` (release uses the current `user` text): success `message = "Reservation <id>: <status>."`, `error = ""`, refresh parts and reload holds; failure `showError` plus `refreshParts()` (confirm also `loadReservations(false)`).
- `showError(err)`: `message = ""`, `error = err?.body?.message || "Reservation request failed."`.
- Markup: header text about 15-minute holds and mock identities not being authentication; inputs Job ID (number, min 1), Part (drop-down, first option "Select a part"), Quantity (number, min 1, default 1), User, Request ID, "Job notes (optional)"; hint "Reuse the same request ID and content to retry; use a new ID for a new reservation."; buttons "Reserve" and "Load job reservations"; part rows `sku — name: quantity` plus "Unavailable" at 0 and a "Refresh stock" button; hold rows with id, SKU × quantity, status, owner, expiry, "Confirm" and "Release as <user>" (or "Release as user" when empty) (AC-5.8, AC-4.3, AC-6.3).

## Data ownership

Component state only; no persistence, no logging of `user` (PII-04).

## Internals

- Pure helpers `canReserve(state)`, `reserveMessage(result)`, `releaseLabel(user)`, `errorText(err)` hold the decisions so the component renders and delegates. [Target intention]
- Ordering of effects matches the legacy (stock refresh then holds reload) so the screen text after each action equals the legacy's.
- A second click while a request is in flight is not guarded in the legacy (no disabled state in `frontend/src/app/parts-reservation/parts-reservation.component.ts:47-66`); the target adds no guard. Retry safety comes from the request id (AC-5.12). [Confirmed fact for the legacy; Target intention to keep it]
- Tests are ported from baseline #49 (`frontend/test/feature-2-screen.test.cjs:25-90`, a source-text test) to behaviour tests with Testing Library; scenarios PS-04, PS-05, RP-12 to RP-15, CR-11, CR-12.

## Integration

Uses `reservationApi` and the models. Backend endpoints: `GET /api/parts`, `GET /api/jobs/{jobId}/reservations`, `POST /api/reservations`, `POST /api/reservations/{id}/confirm`, `POST /api/reservations/{id}/release`. Rendered by `AppShell`.
