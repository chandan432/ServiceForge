# B2 Memory Audit

**Status:** Local pipeline demonstration completed, with design gaps listed below. This is not wired into the IDE agent loop or suitable for sensitive data.
**Design:** [memory-architecture.md](../pipeline/feature-2-memory/memory-architecture.md)
**Model treated as approved for this build:** `sentence-transformers/all-MiniLM-L6-v2` with `sentence-transformers` 3.0.1.
**Token counter:** `tiktoken` `cl100k_base`. This is the training counter from the design, not a host-model billing count.

## What ran

Commands, from the repository root, after installing
`memory_pipeline/requirements.txt` and caching the model. The first model
download requires network access. The store path below must not already exist
to reproduce the fresh-write receipts:

```bash
mkdir -p /tmp/serviceforge-b2-review
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 PYTHONPATH=. \
  python -m memory_pipeline.demo \
  --store /tmp/serviceforge-b2-review/memory_store.json \
  --evidence memory_pipeline/run-evidence.json
```

The offline run used a fresh temporary store. Its contents matched the
sanitized store included in this submission. Subsequent runs with the same
store report duplicates rather than new writes. Non-model checks also passed:

```bash
PYTHONPATH=. python -m unittest memory_pipeline.test_pipeline
```

Result: 8 tests passed. No Feature 2 application code was implemented.

## Round trip

The write hook stored four source-backed records and discarded two candidates before or during filtering:

| Candidate | Result |
|---|---|
| Feature 1 45-minute travel buffer | Stored as `active` |
| Historical overlap defect and A2 correction | Stored as an `episodic` lesson |
| A3 15-minute expiry | Stored as `proposed`, not approved |
| Build-skill reference | Stored as procedural context |
| Maven stdout | Discarded as `discarded_payload`; not present in the store |
| "All tests passed" without evidence | Discarded as `unverified_success_claim` |

A new store reader then loaded `memory_store.json` from disk. The Feature 2 entry point retrieved memory before assembling its execution input. The trace is `retrieve`, then `assemble`.

The injected block contains the travel-buffer decision and the overlap lesson. It is 212 tokens, below the 500-token ceiling. A second retrieval produced one memory block rather than appending another block.

## Retrieval checks

- A paraphrased query about crossed appointment times ranked the overlap lesson first, with normalized relevance 0.785. This used the local embedding model, not keyword matching.
- The design role also retrieved the proposed expiry and labelled it `proposed`.
- The build role did not include that proposed expiry.
- A query in another repository namespace stopped with `mandatory source unavailable: scheduling.travel-buffer` and injected nothing.
- A corrupt store raises `StoreCorruptError` instead of being treated as empty.

## Design versus build

| B1 requirement | What the code does | Gap |
|---|---|---|
| Background write hook and retain/discard filter | A daemon thread filters, embeds, and atomically publishes JSON | Filtering is heuristic and does not guarantee removal of sensitive data; queue overflow was not exercised |
| Provenance and status | Records include source, time, type, and status | Caller-supplied provenance is not automatically verified against source files or revisions |
| Local JSON plus local vector search | Canonical JSON plus embeddings from the approved local model | No hosted vector database, as B1 selected |
| Hybrid rank and 500-token ceiling | Exact required topic first, then semantic rank, then measured packing | Exact 500-token boundary and all B1 budget zones were not exhaustively tested; the procedural skill was below the relevance floor |
| Namespace isolation | Namespace is filtered before ranking | A permitted cross-branch allowlist was not part of this demo |
| Just-in-time injection | Feature 2 entry retrieves immediately before input assembly | This is a local script, not the IDE agent loop |
| Summaries | Derived feature summaries link member IDs and do not replace source records | They are not prose summaries |
| Design audit | This report | Remaining gaps are listed below |

## Remaining gaps

- The pipeline is not connected to Copilot or another live IDE session.
- The filter uses limited pattern matching on candidate text and topic; it is
  not a security or privacy boundary and does not inspect every metadata field.
  Use only sanitized training inputs, not real customer data or secrets.
- Sources and revisions are not revalidated at retrieval, so stale records can
  be returned. The index is not checked for consistency or rebuilt on load.
- The 8,000-token controlled invocation budget and model-specific token count
  are not enforced. The demonstrated ceiling is for the memory block only.
- Summary text is a derived member list, not a hierarchical prose summary.
- The recorded model revision is the model name plus library version, not an upstream commit hash. Retrieval rejects differing recorded model/revision values, but cannot detect changed model weights under the same value.
- A failed write was tested through two retries. The demo did not fill the
  100-event queue, and permitted cross-branch reads were not exercised.
- Feature 2 business questions, including retry status after release or expiry, remain unresolved and were not implemented.

## Addendum — pipeline integration (C2 follow-up)

- `memory_pipeline/pipeline_step.py` exposes the read and write paths as a
  stage command (`retrieve --role ba|developer|tester|reviewer`, `remember`).
  `pipeline/orchestration.md` runs it before the BA and Developer stages and
  after an approved review. It is invoked by agents or the orchestrator as a
  command; it is still not an automatic IDE hook.
- Exit codes are fail-closed: 2 for STOP (nothing injected or stored) and 3 for
  an unavailable model or corrupt store. `remember` refuses a source path that
  does not exist and defaults provenance to the current Git branch and HEAD.
- Permitted cross-branch recall is now exercised: `--allow-source
  branch@revision` admits records from another branch; without it they are
  excluded (unit-tested with the deterministic test embedder).
- Defect fixed: the recorded model revision appended model-card metadata that
  newer, unpinned `transformers` releases populate. A fresh install therefore
  computed a different revision and every retrieval stopped with "revision
  mismatch". The identity is now model name plus `sentence-transformers`
  version only, matching the committed store; a regression test covers it.
  Re-run against the committed store with the real model: the developer stage
  selected the travel-buffer decision and the overlap lesson (152 tokens) and
  the BA stage added the proposed expiry (212 tokens, as in the original run).

## Addendum 2026-12-03: provenance guards and withheld Feature 5 records

- `remember` now stops (exit 2, store untouched) unless the cited source is committed
  at the cited revision and its working-tree content equals that committed blob.
- `--evidence-ref` must be a committed file at HEAD and must not be git-ignored, so
  `.pipeline-runs/` paths are refused; curate evidence under `docs/evidence/` first.
- `--status active` requires `--approval-ref`; `proposed` does not.
- Six new tests in `ProvenanceGuardTests` cover each refusal and the accepted path.
- Three Feature 5 review-outcome records (disposable pipeline-run branches, source
  `docs/reviews/feature-5-review.md` never committed) were removed from the store.
  The store keeps 5 records; the Feature 2 review record cites `docs/evidence/`.
