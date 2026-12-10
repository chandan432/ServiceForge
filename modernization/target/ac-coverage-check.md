# AC coverage check

Status: draft. I had no shell in this invocation, so I could not run `node scripts/re/e2-checks.mjs stories`. The figures below are derived by hand from the files I wrote, using the same rule the script uses (an AC id counts as covered when it appears in any file under `behavioral-test-scenarios/`). The runner's output of the script is the count of record; if it differs, it wins and this file must be corrected.

## Coverage

| Measure | Value | How derived |
|---|---|---|
| E1 acceptance criteria | 111 | `modernization/specify/functional-requirements.md`: F-1 9, F-2 13, F-3 8, F-4 8, F-5 20, F-6 10, F-7 8, F-8 7, F-9 9, F-10 6, F-11 7, F-12 6 |
| E1 AC ids used in `feature-stories.md` | 111 | S-01 to S-13 carry every catalogued id; S-14, S-16 and S-19 repeat some |
| Target-only ids (`T-AC-n`) defined | 8 | T-AC-1 to T-AC-6 from `task-backlog.md`; T-AC-7 and T-AC-8 defined in `feature-stories.md` |
| Fabricated AC ids in stories | 0 | every id in the stories exists in the catalogue or is a defined `T-AC-` |
| Scenario files | 14 | one per capability, listed below |
| E1 ACs covered by at least one scenario | 111 of 111 (100%) | by hand |
| Routed modules with an LLD | 12 of 12 | slug rule applied to the 12 routing-table modules |

Expected script output (hand-derived, not run):

```
stories: 111 E1 AC ids used, 8 target-only (T-AC-) ids
AC coverage: 111/111 (100%) covered by 14 scenario file(s); non-blocking
lld: 12/12 routed modules have a low-level design
```

Scenario files: `technician-availability` (F-1, F-3), `book-job` (F-2), `part-stock` (F-4), `reserve-part` (F-5), `confirm-release-reservation` (F-6), `dispatcher-technician-match` (F-7), `dispatcher-stock-and-hold` (F-8), `dispatcher-dispatch-prep` (F-9), `dispatcher-backend-connection` (F-10), `demo-data-and-cors` (F-11), `workspace-page` (F-12), `error-contract`, `pii-compliance`, `delivery-gates`.

Covering an id is not the same as proving it. The weaker cases, listed so the percentage is not read as strength:

| Weak cover | ACs | Why |
|---|---|---|
| Scenario exists but the expected value is not known | AC-2.9 (BJ-06, EC-02), AC-1.7 refusal status (TA-04), AC-11.7 response headers (DD-04) | E1 marks the legacy status or body NEEDS-EVIDENCE; the scenario defers to the T-01 measurement and has no fixed expected value until that runs |
| Baseline anchor is partial | AC-5.10, AC-5.16, AC-6.3, AC-9.9, AC-8.3, AC-10.6, AC-9.1, AC-10.1, AC-7.6 | the locked baseline marks these "partial" (`regression-baseline.md`, tests #41 to #49); the remainder is a new probe |
| Anchored only to E1's unlocked gap scenarios, not the baseline | AC-1.4, AC-1.5, AC-1.6, AC-2.2, AC-2.5, AC-2.6, AC-2.10, AC-3.2, AC-3.3, AC-3.5, AC-4.2, AC-4.6, AC-4.7, AC-5.7, AC-5.8, AC-5.9, AC-5.20, AC-6.2, AC-7.3, AC-8.7, AC-9.3, AC-9.6, AC-10.2, AC-12.3 | gap scenarios are draft and must first pass on the legacy |
| Absence scenarios (a search finds nothing) | AC-3.4, AC-7.4, AC-8.4, AC-9.4, AC-10.3, AC-11.3, AC-11.4, AC-11.6, AC-12.1, AC-12.2, AC-12.4, AC-12.5, AC-12.6 | there is no behaviour to run; the test is a source search or a render with no props |

## Uncovered acceptance criteria

By my hand count **none**: all 111 E1 ids appear in at least one scenario file. No id is omitted or summarised away. If the runner's script reports any, they are the ones to add here with their id.

Target-only ids and where they are tested: T-AC-1 `delivery-gates` DG-01; T-AC-2 `pii-compliance` PC-01, PC-03, PC-04; T-AC-3 PC-02; T-AC-4 DG-02; T-AC-5 DG-03; T-AC-6 DG-04; T-AC-7 DG-05; T-AC-8 DG-06. (The script does not count `T-AC-` ids in coverage; they are listed here because they would otherwise be invisible.)

Gaps that are not AC ids but are real:

- NFR-10, NFR-11, NFR-12, NFR-13, NFR-14, NFR-15 and NFR-16 have named tests but no pass threshold; each is NEEDS-EVIDENCE with the measurement named in `target-test-strategy.md`.
- The applicable privacy regulation and residency have no test (A-4).
- Baseline test #20 (a structural source-text check) conflicts with the target design that routes a job read through the Scheduling module; it is changed, not covered, and needs a person's approval (see `traceability-note.md`, B-4).
