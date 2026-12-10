---
name: re-test-baseline
description: Use for the test-baseline half of Phase 4 in reverse engineering. Audit the test pyramid against the code graph, snapshot only what passes today into the locked regression baseline, add gap scenarios anchored to acceptance-criteria ids, and flag reusable fixtures.
---

# Phase 4: the immutable test baseline

Follow `re-evidence-discipline`. Outputs under `modernization/document/test-baseline/`: `test-audit.md`, `regression-baseline.md`, `gap-scenarios.md`.

## Step 0
Run `node scripts/re/coverage-map.mjs` and `node scripts/re/baseline.mjs` (the second runs the legacy suites in a throw-away worktree and takes about a minute). Read `analyse/coverage-map-raw.md` and `document/test-baseline/regression-baseline-raw.md`. **The coverage map is a name-match approximation from the graph and test text, not a coverage run; say so in the audit and never call it measured coverage.**

## test-audit.md
The pyramid as it is: unit, integration (Spring MVC tests), contract (MCP), UI-source (Node test of the Angular source), end to end (none unless found). Counts per layer from the raw baseline. Which production types and methods no test references (from the coverage map, with the approximation label). Which acceptance criteria in `specify/functional-requirements.md` have no referencing test. Fixtures and helpers that could be reused in the target, flagged `REUSABLE` with the file and lines.

## regression-baseline.md (locked)
Snapshot **only tests that pass today**, from `regression-baseline-raw.json`: one row per test with suite, test id, the AC ids it exercises (cited by reading the test, not guessed), and the production behaviour it pins. A failing or skipped test is listed under `## Not in the baseline` with the reason; it is never silently dropped and never "fixed". The file begins with `Status: locked` and the commit hash, and the sentence "Locked immutable: nothing may weaken it; only a human-approved revision, recorded in status, can change it." The runner records its SHA-256; do not edit it after the lock.

## gap-scenarios.md
For every AC id with no covering baseline test, a scenario in Given / When / Then form, anchored to the AC id and to the production code that implements it (`path:Lstart-Lend`). Gap scenarios describe current legacy behaviour, so they can be run against the legacy to prove they pass before they join any baseline. They are not part of the lock until a human approves them. Do not invent behaviour: a scenario you cannot ground in a cited line is `NEEDS-EVIDENCE`.

```
Required headings (test-audit.md)
## Method and limits
## Pyramid
## Unreferenced production code
## ACs without a covering test
## Reusable fixtures
```
```
Required headings (regression-baseline.md)
## Status
## Baseline tests
## Not in the baseline
```
```
Required headings (gap-scenarios.md)
## Scenarios
## Grounding
```

## Self-check before reporting done
1. The baseline row count equals the pass count in `regression-baseline-raw.json`; the audit counts match the raw file.
2. Every baseline row cites a real test file and lines (`cite-check` clean on all three files).
3. `regression-baseline.md` says `Status: locked`; every non-passing test is listed with its reason.
4. Every AC without a baseline test has exactly one gap scenario; none is invented.
5. The audit labels the coverage map as an approximation.
