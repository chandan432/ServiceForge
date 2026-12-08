# Feature 5 — Decisions

- **Endpoint:** `GET /api/parts/below-threshold?threshold=<n>` in `ReservationController`. It is a literal path, so it wins over `GET /api/parts/{sku}`. Only GET is mapped.
- **Threshold parsing:** The controller takes `threshold` as an optional raw `String`. `ReservationService.parseThreshold` runs before the lock is taken. It accepts only 1–10 ASCII digits that fit in `int`. Missing, blank, decimal, signed, non-numeric and overflow values all throw a 400 `ApiError` whose message starts with `threshold`. Raw input is never echoed in the message.
- **Comparison and order:** strict `availableQuantity < threshold`, sorted by SKU ascending, no pagination. These are spec assumptions A1–A4, which are still unconfirmed.
- **Availability source:** the same `synchronized (store)` + `expireDue(Instant.now())` + `store.inventory().parts()` path as `catalogue()`. There is no second stock calculation and no state write other than lazy expiry. No idempotency record is created.
- **Response:** the immutable `Part` record (`sku`, `name`, `availableQuantity`), as in `GET /api/parts`. No new DTO.
- **405 behaviour:** not changed. Only a GET mapping exists, and the existing handlers are untouched.
- **Travel buffer:** not referenced (see memory `mem-7eef0e3dbfa6`).
