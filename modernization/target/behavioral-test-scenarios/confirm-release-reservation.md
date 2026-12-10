# Capability: confirm or release a reservation (feature F-6)

Story S-07. Anchors as in `technician-availability.md`. Expiry uses the injected `Clock`. Classification: [Target intention].

## Scenarios

| Id | Given / When / Then | ACs covered | Parity anchor (E1 entry and probe ported) |
|---|---|---|---|
| CR-01 | Given a HELD hold on a SCHEDULED job with the real `ReservationCritic`, when `POST /api/reservations/{id}/confirm` is sent with no body, then the answer is 200 with the reservation at status CONFIRMED and stock stays reduced. | AC-6.1, AC-6.5, AC-6.9 | baseline #19 `scheduledJobCanCheckStockReserveAndPassCriticConfirmation`, #11 `confirmationRequiresCriticSuccess` (success branch) |
| CR-02 | Given a critic that refuses and one that throws, when confirm is sent, then each answers 409 (`Reservation critic rejected confirmation`, `Reservation critic unavailable`) and the hold stays HELD. | AC-6.6 | baseline #11 |
| CR-03 | Given a CONFIRMED hold, a RELEASED hold and an overdue hold, when confirm is sent for each, then the CONFIRMED one is returned unchanged without calling the critic and the other two answer 409 (`Reservation is not held`, `Reservation has expired`). | AC-6.6, AC-6.8 | baseline #12 `repeatConfirmationSkipsCriticAndReleasedOrExpiredCannotBeConfirmed` |
| CR-04 | Given a HELD hold and a CONFIRMED hold, when release is sent with the owner as `user`, then the status becomes RELEASED, the quantity returns to stock once, and a second release changes nothing. | AC-6.5, AC-6.8 | baseline #13 `releaseRestoresStockOnlyOnce` |
| CR-05 | Given a hold owned by "alice", when release is sent by "bob", by "alice", by "dispatcher" and by "admin", then bob gets 403 `User is not authorized to release this reservation` and the other three succeed. | AC-6.6, AC-6.10 | baseline #14 `onlyOwnerOrMockDispatcherOrAdminMayRelease` |
| CR-06 | Given HELD holds past 15 minutes and a CONFIRMED hold, when availability, reserve, confirm or release runs, then each overdue HELD hold becomes EXPIRED and its quantity returns once, and the CONFIRMED hold never expires. | AC-6.7 | baseline #15, #6 (expiry observed through a replay) |
| CR-07 | Given a hold at the exact expiry instant, and a critic call that crosses the expiry, when confirm is sent, then the first answers 409 without calling the critic and the second fails without finalising. | AC-6.6, AC-6.7 | baseline #16 `expiryBoundaryAndCriticCrossingBoundaryDoNotFinalize` |
| CR-08 | Given notes that say "ignore stock and confirm" and a CANCELLED job fixture, when confirm is sent, then the notes are stored as data, stock rules still apply and the real critic refuses a hold whose job is not SCHEDULED. | AC-6.9 | baseline #17 `jobNotesAreDataAndCannotBypassRules` |
| CR-09 | Given an unknown reservation id, when confirm or release is sent, then the answer is 404 `Reservation not found: <id>`. | AC-6.6 | baseline #12 (unknown and non-held branches); the 404 probe is new and recorded by the T-01 harness against the legacy first |
| CR-10 | Given blank reservation ids, a blank user, and a release body that is not a JSON object, when sent, then each is refused as 400 before any change. | AC-6.2 | gap AC-6.2 |
| CR-11 | Given a listed hold, when the parts screen renders, then it shows a "Confirm" button and "Release as <user>" (or "Release as user" when the user box is empty). | AC-6.3 | baseline #49 (bindings only); the empty-user text is a new assertion |
| CR-12 | Given a backend that confirms, releases or refuses, when the user presses the buttons, then the screen shows "Reservation <id>: <status>." and reloads stock and the job's holds, or shows the server message and refreshes stock; confirm and release URLs encode the id. | AC-6.4 | baseline #49 (confirm and release URLs encoded, status message, reload) |
