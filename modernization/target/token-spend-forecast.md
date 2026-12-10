# Token spend forecast

Status: draft. **Every figure below is illustrative.** It is a planning formula applied to the line counts of `modernization/target/module-scores-raw.md`, not a measurement, and no real run was used to calibrate it.

## Forecast

Formula (illustrative):

`ceiling(module) = C + (L x t x M)`

- `C` = fixed context per module conversion: 20,000 tokens (illustrative; target architecture, ADRs and the module's ACs loaded once).
- `L` = lines of the module (`module-scores-raw.md`).
- `t` = 12 tokens per line (illustrative).
- `M` = mode multiplier (illustrative): Automated transform 1, Rewrite 3, Rewrite with compliance review 4 (extra pass for the review step).

Cache target (illustrative): 70% of `C` is served from cache for the second and later modules of a batch, because the batch shares the architecture and ADR context. Effective batch ceiling = sum of module ceilings minus 0.70 x C x (modules in batch minus 1).

| Module | Lines | Mode | M | Ceiling (illustrative tokens) |
|---|---|---|---|---|
| `com.serviceforge` | 27 | Rewrite with compliance review | 4 | 21,296 |
| `com.serviceforge.controller` | 243 | Rewrite with compliance review | 4 | 31,664 |
| `com.serviceforge.data` | 110 | Rewrite with compliance review | 4 | 25,280 |
| `com.serviceforge.dto` | 113 | Rewrite with compliance review | 4 | 25,424 |
| `com.serviceforge.model` | 134 | Rewrite with compliance review | 4 | 26,432 |
| `com.serviceforge.service` | 482 | Rewrite with compliance review | 4 | 43,136 |
| `dispatcher-mcp/src` | 266 | Rewrite with compliance review | 4 | 32,768 |
| `frontend/src/app` | 34 | Automated transform | 1 | 20,408 |
| `frontend/src/app/models` | 59 | Rewrite with compliance review | 4 | 22,832 |
| `frontend/src/app/parts-reservation` | 93 | Rewrite | 3 | 23,348 |
| `frontend/src/app/services` | 58 | Automated transform | 1 | 20,696 |
| `frontend/src/app/technician-calendar` | 75 | Rewrite with compliance review | 4 | 23,600 |
| **Total** | 1,694 | | | **316,884** |

Line total is the sum of the module lines in the raw file (27+243+110+113+134+482+266+34+59+93+58+75 = 1,694; the subject has 1,889 lines in 45 files, the rest sits in files outside the 12 modules' counted types, for example configuration and test-support files: [ASSUMPTION], not checked).

Batch groupings (follow the conversion order of `complexity-routing-table.md`):

| Batch | Modules | Sum of ceilings | Cache saving (0.70 x 20,000 x (n - 1)) | Effective ceiling |
|---|---|---|---|---|
| B1 backend shared core | `com.serviceforge.model`, `com.serviceforge.dto`, `com.serviceforge.data`, `com.serviceforge` | 98,432 | 42,000 | 56,432 |
| B2 backend logic and API | `com.serviceforge.service`, `com.serviceforge.controller` | 74,800 | 14,000 | 60,800 |
| B3 MCP server | `dispatcher-mcp/src` | 32,768 | 0 | 32,768 |
| B4 frontend base | `frontend/src/app/models`, `frontend/src/app/services`, `frontend/src/app` | 63,936 | 28,000 | 35,936 |
| B5 frontend screens | `frontend/src/app/parts-reservation`, `frontend/src/app/technician-calendar` | 46,948 | 14,000 | 32,948 |
| **Total** | 12 modules | 316,884 | 98,000 | **218,884** |

What the forecast excludes (illustrative scope): harness, CI gates, Dockerfiles and the parity run (T-01, T-02, T-23 to T-25), test writing, retries after a failed review, and the story stage (E2 Step 3). Add a retry reserve of 25% of the effective total (illustrative) when budgeting: 218,884 x 1.25 = 273,605 tokens.

Per-batch ceiling is a stop rule for the build agent: when a batch reaches its effective ceiling, stop and report rather than continue. Replace every figure here with a measured value after the first batch (B1) completes.
