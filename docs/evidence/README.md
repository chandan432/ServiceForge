# Curated run evidence

Pipeline runs write to `.pipeline-runs/`, which is git-ignored. Anything that must
survive a clone (a memory record's `--evidence-ref`, a review citation, a demo slide)
is copied here with `node scripts/curate-evidence.mjs <run-id>`.

What the tool does: copies only an allowlist (reports, QA summary, live-MCP results,
dependency audit, review, hook attestation, receipts), rewrites local absolute paths,
refuses any file the secrets scanner flags or that is larger than 1 MiB, and writes a
`MANIFEST.md` with SHA-256 per file. It never copies transcripts, event streams,
prompts, usage files, logs or worktrees. Memory writes that cite evidence require it to
be a committed, non-ignored file (`pipeline_step remember` checks this).

| Run | What it is | Status |
|---|---|---|
| [20261203T063633-verify](20261203T063633-verify/MANIFEST.md) | Re-verification of the built Feature 2 through the runner | Review **No-Ship** (S-1, S-4). Real, cited by the Feature 2 memory record |
| [20261203T070111-new-feature](20261203T070111-new-feature/MANIFEST.md) | **Disposable** Feature 5 demo built end to end by agents in a throwaway worktree | Review **No-Ship** (S-1, S-4, D-1, D-3). **Feature 5 is not an approved change to the application and is not in the repository.** Its spec, code and tests exist only inside `review/application.diff` here |

Limits: this is a copy, not the original run; the transcripts that show the host invoking
the hook stay in the ignored run folder. `review/hook-attestation-posthoc.md` in the Feature 5
run was rebuilt afterwards by `scripts/attest-run.mjs` from the raw event logs and the
worktree's hook log (the run itself predates the attestation stage).
