# Secrets-hook attestation for the reviewed diff

Host: copilot. Status: **complete**. Agent write calls: 10; blocked by the hook: 0.

Method: each write-tool call is paired with the hook's own decision by SHA-256 of its arguments, then all calls are replayed in order over the base revision. A file counts only if the replay is byte-identical to the file in the worktree, so later edits are covered. Writes from failed attempts are included.

| File in final diff | Agent writes | Hook decisions | Replay vs final file | Attested |
|---|---|---|---|---|
| `backend/src/main/java/com/serviceforge/controller/ReservationController.java` | 2 | no-objection | exact | yes |
| `backend/src/main/java/com/serviceforge/service/ReservationService.java` | 2 | no-objection | exact | yes |
| `backend/src/test/java/com/serviceforge/controller/Feature5LowStockDefinitionOfDoneTest.java` | 1 | no-objection | exact | yes |
| `pipeline/decisions/feature-5-decisions.md` | 1 | no-objection | exact | yes |
| `pipeline/features/feature-5-low-stock-parts-query.md` | 3 | no-objection | exact | yes |
| `pipeline/qa/feature-5-dod-map.md` | 1 | no-objection | exact | yes |

Every file in the final diff is attested.


Native host transcripts (read them; they show the host invoking the hook): 20261203T070111-new-feature/<stage>/attempt-*-transcript.md (run folder, not committed).

Limits: the hook log is a local file that the runner snapshots per stage; it is not tamper-proof. Shell-generated writes, unknown tools and encoded secrets are outside the hook's scope. This is evidence for the checklist item S-1 and does not replace the reviewer's decision.
