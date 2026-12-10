# Source Inventory

Status: draft

## Scope

Subject: `backend/`, `frontend/` and `dispatcher-mcp/` at git tag `legacy-frozen-v1` (commit 3eeb39c). The census covers 68 files and 17684 lines (source: `modernization/scan/source-inventory-raw.md`, tool `scripts/re/census.mjs`). All counts below are copied from that raw file; none is tallied by hand.

## Inventory by language and kind

| Language | Kind | Files | Lines |
|---|---|---|---|
| CSS | production | 4 | 78 |
| HTML | production | 4 | 108 |
| JSON | build/config | 6 | 145 |
| JSON | generated (lock file) | 2 | 13600 |
| JavaScript | test | 2 | 420 |
| Java | production | 24 | 1109 |
| Java | test | 6 | 989 |
| Markdown | other | 1 | 159 |
| Other | build/config | 2 | 408 |
| Other | other | 1 | 2 |
| Properties | build/config | 2 | 24 |
| TypeScript | production | 13 | 594 |
| XML | build/config | 1 | 48 |

Per-component production layout (file names from the raw "Every file" table):

- Backend, package-by-layer under `backend/src/main/java/com/serviceforge/`: `controller` (3 files: `JobController.java`, `ReservationController.java`, `TechnicianController.java`), `data` (`MockDataStore.java`), `dto` (8 files), `model` (6 files), `service` (5 files), plus `ServiceForgeApplication.java`.
- Frontend, under `frontend/src/app/`: `technician-calendar`, `parts-reservation`, `services`, `models`, plus the root app component and module.
- MCP server: `dispatcher-mcp/src/backend.ts` and `dispatcher-mcp/src/index.ts`.
- Tests (8 files, per the raw file): 6 Java tests under `backend/src/test/java/`, `dispatcher-mcp/test/feature-4.test.mjs`, `frontend/test/feature-2-screen.test.cjs`.

## Production source denominator

**45 production files, 1889 lines** (raw: "Production source (the denominator for coverage and dead-code claims)"). Composition: Java 24 files / 1109 lines, TypeScript 13 / 594, CSS 4 / 78, HTML 4 / 108. Lock files (13600 lines), tests and build config are excluded from the denominator.

## Outside the reverse-engineering scope

These tracked top-level entries are the forward-engineering factory, not legacy source, and are not evidence about the application (counts from the raw file):

| Entry | Files |
|---|---|
| `.c2-hook-evidence` | 1 |
| `.claude` | 12 |
| `.github` | 18 |
| `.gitignore` | 1 |
| `.mcp.json` | 1 |
| `.vscode` | 1 |
| `AGENTS.md` | 1 |
| `CLAUDE.md` | 1 |
| `README.md` | 1 |
| `docs` | 39 |
| `memory_pipeline` | 17 |
| `pipeline` | 66 |
| `plugins` | 18 |
| `scripts` | 5 |

## Suspected injection

None found in the files read for this phase.
