# Capability: check part stock (feature F-4)

Story S-04. Anchors as in `technician-availability.md`. Classification: [Target intention].

## Scenarios

| Id | Given / When / Then | ACs covered | Parity anchor (E1 entry and probe ported) |
|---|---|---|---|
| PS-01 | Given the seeded backend, when `GET /api/parts` is called, then three parts come back ordered BELT-01 "Drive belt" 5, FILTER-01 "Air filter" 10, VALVE-01 "Valve" 0, each with `sku`, `name` and a whole-number `availableQuantity`. | AC-4.1, AC-4.7, AC-4.8 | baseline #2 `catalogueAndJobReservationsUseSameStore`, #22 `apiCatalogueReservationAndJobListReflectSameInventory`; gap AC-4.7 for ordering |
| PS-02 | Given the seed, when `GET /api/parts/NOPE-01` and a lookup with a blank SKU at service level are made, then they answer 404 `Part not found: NOPE-01` and 400 `SKU is required`. | AC-4.2, AC-4.5 | baseline #21 `Feature2RestDefinitionOfDoneTest#apiErrorsForInvalidUnknownAndInsufficientRequests` (404 unknown part); gap AC-4.2 (blank SKU at service level; the HTTP route with a blank segment is NEEDS-EVIDENCE and is recorded by the harness) |
| PS-03 | Given a hold that is past its 15 minutes, when the catalogue or one part is read, then the overdue hold expires first and the part shows its returned stock, once only. | AC-4.4 | baseline #15 `fifteenMinuteHoldsExpireBeforeEveryStockOperationAndOnlyOnce`, using the injected `Clock` instead of waiting |
| PS-04 | Given a catalogue where VALVE-01 has quantity 0, when the parts screen opens and "Refresh stock" is pressed, then each part is listed `sku — name: quantity`, VALVE-01 carries "Unavailable", the list loads on open and the button reloads it. | AC-4.3 | baseline #49 `screen delegates stock, reserve, confirm and release; displays unavailable and critic failure` (Unavailable text, load on open, refresh binding); frontend test ported to Vitest |
| PS-05 | Given the catalogue request fails once with `{message: "m"}` and once without a message, when the screen loads, then it shows `m`, then "Reservation request failed." | AC-4.6 | gap AC-4.6 |
