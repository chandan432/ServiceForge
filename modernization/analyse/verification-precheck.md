# Verification pre-check (AI, not a human confirmation)

Written by Claude on 2026-12-10 for the ten citations in `verification-sample.md`. It is a pre-check that saves time: the human confirmation that the kata grades is still yours. Nothing here is signed on anyone's behalf.

Method: for each sampled citation I opened the document line that makes the claim and the cited source lines at the frozen tag `legacy-frozen-v1`, and compared them. Extra citations in the same claim were opened too.

| # | Cited source | Claim in the document | Result |
|---|---|---|---|
| 1 | `ReservationService.java:183` | Parts Reservation calls `store.getAllJobs()` (scheduling context) | Holds: line 183 is `store.getAllJobs().stream().filter(...)` |
| 2 | `ReservationService.java:104` | `HashMap` is a library terminal boundary, example call site | Holds: line 104 is `new HashMap<>(state.parts())` (the count 11 comes from the graph tool, not this line) |
| 3 | `dispatcher-mcp/src/backend.ts:6-28` | MCP re-validates payloads with its own zod copies of backend shapes | Holds: `jobSchema`, `technicianSchema`, `conflictsSchema` are in those lines. Extra cites also hold: `INVALID_RESPONSE` at `backend.ts:92-97`, `getSkills()` at `Technician.java:43-45` |
| 4 | `Reservation.java:5-11` | Immutable record; `withStatus` returns a copy | Holds |
| 5 | `frontend/package.json:25` | `@angular/compiler-cli` `^17.3.0`, dev | Holds |
| 6 | `ReservationService.java:71` | Nested record `ReserveOutcome(result, created)` | Holds |
| 7 | `dispatcher-mcp/src/backend.ts:27` | The MCP schema requires `endTime` in a conflict | Holds |
| 8 | `dispatcher-mcp/src/index.ts:59` | MCP `get_technician_availability` returns the technician's `name` | **Substance holds, citation is one line off.** `name: tech.name` is on line 58; line 59 is the `skillMatch` line. The other cites in the same row are right (`index.ts:15` schema, `:137` dispatch brief, `MockDataStore.java:66-68` names) |
| 9 | `ReservationController.java:49` | `ReservationController.reserve` is the reserve entry point | Holds. Extra cites hold: `ReservationService.java:73` and `index.ts:81` (`reserve_part_for_job`) |
| 10 | `JobController.java:74-75` | `IllegalArgumentException` is mapped to a 404 `ApiError` | Holds. The rule it supports also holds: `TechnicianAvailabilityService.java:87-88` throws "No technician with id" |

Summary: 9 of 10 hold exactly; 1 holds on substance with a one-line citation drift. No claim was invented or contradicted by the source. The kata's own rule says one failed claim rejects the artifact; a one-line drift on a true claim is a citation-quality note, not an INVENTED or INCORRECT claim, but that call is yours.

Open `verification-sample.md`, look at the ten locations yourself, and fill in your own name and date.
