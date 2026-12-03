# Native secrets-hook evidence for the reviewed diff

Recorded by the runner: every write-tool call made by an agent through Copilot CLI with the repository hook `.github/hooks/secrets-scan.json` active, paired in call order with the hook's own decision log (`.c2-hook-evidence/events.jsonl`, which stores argument hashes, not content).
Native transcripts: ba/attempt-*-transcript.md, developer/attempt-*-transcript.md, tester/attempt-*-transcript.md in this run folder.

- Write-tool calls: 10; hook decisions: no-objection
- Files in the final diff: 6; covered by hooked agent writes only: 6

| File in final diff | Agent writes | Hook decisions | Covered |
|---|---|---|---|
| `backend/src/main/java/com/serviceforge/controller/ReservationController.java` | 2 | no-objection | yes |
| `backend/src/main/java/com/serviceforge/service/ReservationService.java` | 2 | no-objection | yes |
| `backend/src/test/java/com/serviceforge/controller/Feature5LowStockDefinitionOfDoneTest.java` | 1 | no-objection | yes |
| `pipeline/decisions/feature-5-decisions.md` | 1 | no-objection | yes |
| `pipeline/features/feature-5-low-stock-parts-query.md` | 3 | no-objection | yes |
| `pipeline/qa/feature-5-dod-map.md` | 1 | no-objection | yes |

Every file in the final diff was produced only by agent write calls that the native hook scanned and did not object to.
