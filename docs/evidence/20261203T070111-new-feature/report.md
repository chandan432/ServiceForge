# Pipeline run 20261203T070111-new-feature

- **Pipeline:** new-feature — Develop a new feature from a one-line intent in an isolated worktree, with a human spec approval.
- **Status:** escalated
- **Elapsed:** 271s of 2700s
- **Tokens:** 641,739 of 4,000,000 (uncached input 151,639, cache read 464,462 = 75% of input, output 25,638)
- **AI credits:** 68.19 of 600; model requests 25

| Stage | Status | Attempts | Time (s) | Tokens | AI credits | Result |
|---|---|---|---|---|---|---|
| preflight | passed | 1/1 | 6/180 | 0 | 0 | prerequisites present; wiring check passed at 924b01e |
| worktree | passed | 1/1 | 0/120 | 0 | 0 | isolated worktree on branch pipeline/20261203T070111-new-feature from 924b01e |
| memory-read-ba | passed | 1/2 | 8/300 | 0 | 0 | 1 records, 81/500 tokens (design scope) |
| ba | passed | 1/2 | 44/600 | 190,823 / 1,500,000 | 14.02 | spec pipeline/features/feature-5-low-stock-parts-query.md with 11 DoD items; 7 model calls, 190823 tokens, 14.023 AI credits |
| spec-approval | passed | 2/1 | 0/600 | 0 | 0 | approved by a human (--approve) |
| memory-read-build | passed | 1/2 | 9/300 | 0 | 0 | 1 records, 84/500 tokens (build scope) |
| developer | passed | 1/3 | 28/1200 | 90,608 / 3,000,000 | 10.38 | 4 files in scope; compile succeeded; 4 model calls, 90608 tokens, 10.385 AI credits |
| tester | passed | 1/3 | 56/1200 | 169,611 / 3,000,000 | 18.52 | tests compile; 11/11 DoD items mapped; 6 model calls, 169611 tokens, 18.521 AI credits |
| qa | passed | 2/1 | 25/900 | 0 | 0 | 50 backend + 2 node suites passed; 11/11 DoD items traced to passing tests |
| mcp-acceptance | passed | 1/2 | 5/420 | 0 | 0 | 9/9 live MCP checks passed against http://127.0.0.1:62452 |
| dependency-audit | passed | 1/3 | 4/180 | 0 | 0 | 61 findings (4 critical); risk acceptance absent |
| review | passed | 2/2 | 76/900 | 190,697 / 2,500,000 | 25.26 | review saved to docs/reviews/feature-5-review.md: verdict No-Ship; 4 model calls, 93526 tokens, 12.637 AI credits |
| memory-write | passed | 1/2 | 9/300 | 0 | 0 | review outcome stored as episodic lesson mem-e7991987f35d |
| ship-gate | stopped | 1/1 | 0/600 | 0 | 0 | review verdict No-Ship; not passing: S-1, S-4, D-1, D-3 |

## Recovery actions

- **spec-approval:** attempt 1: approval: human approval required for pipeline/features/feature-5-low-stock-parts-query.md; attempt 2: passed
- **qa:** attempt 1: gate: DoD traceability failed: DOD-10: node test 'Feature2RestDefinitionOfDoneTest' did not pass; node test 'Feature2DefinitionOfDoneTest' did not pass; node test 'Feature3DispatchDefinitionOfDoneTest' did not pass; node test 'Feature4AvailabilityRegressionTest' did not pass; node test 'TechnicianAvailabilityServiceTest' did not pass; node test 'JobControllerTest' did not pass; attempt 2: passed
- **review:** attempt 1: invalid-output: last line must start with '**Verdict: Ship.**' or '**Verdict: No-Ship.**'; attempt 2: passed

## Escalation

- **Stage:** ship-gate
- **Kind:** gate
- **Reason:** review verdict No-Ship; not passing: S-1, S-4, D-1, D-3
- **Next step:** A human decides: fix the findings and rerun, or record an explicit risk acceptance. Rerun the gate with node pipeline/runner/run.mjs --resume 20261203T070111-new-feature after changes.
