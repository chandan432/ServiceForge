# B1: Memory Architecture for Feature 2 - Parts Reservation

**Status:** B1 design only. I have not implemented the memory pipeline or run
tests.
**Branch:** `homework/session-b1`, based on `homework/session-a3` at `a68e357`.
**Storage choice:** I selected local JSON plus local vector search.
The embedding model, tokenizer, and reliability limits below are settings I
am proposing for B2. I still need to confirm them before implementation.

## 1. Purpose and boundaries

An agent working on Parts Reservation needs prior rules and useful lessons
without loading the entire conversation. Memory must preserve what a statement
means, where it came from, and whether it is approved, proposed, or historical.

The application still uses an in-memory `MockDataStore`. This design describes
a separate agent-memory store, not a database for jobs or parts. It must not
persist live customer records, stock quantities, reservations, or job notes.
Live business state must be obtained from the application when needed.

Inputs:

- [Repository instructions](../../AGENTS.md).
- [Development workflow](../orchestration.md).
- [Feature 1 decisions](../decisions/feature-1-decisions.md).
- [Booking rule](../rules/no-overlap-booking.md).
- [Feature 2 requirements](../features/feature-2-parts-reservation.md).
- [Proposed A3 architecture](../feature-2-planning/architecture-adr.md).
- [B1/B2 assignment](../../training/ModuleB/assignments/Memory%20Management_Home%20Task.xlsx) (local training material, not committed).

Feature 2 remains unimplemented. Its proposed 15-minute expiry, shared lock,
and release permissions must not be recalled as approved requirements. The
unresolved retry-status question remains unresolved after storage or summary.

## 2. Four memory boxes

These are the assignment's four memory boxes for Feature 2. They are not the
same as the write/store/read pipeline in section 3.

| Box | Assignment location | Feature 2 context mapped here | Read policy |
|---|---|---|---|
| Semantic | [`.github/copilot-instructions.md`](../../.github/copilot-instructions.md), plus current rules and decisions | No real database; constructor injection; one spec per feature; Feature 1's 45-minute buffer must stay unchanged; a reservation references a scheduled job and notes cannot change rules | Read the current source. Inject only the facts this task needs |
| Procedural | Agent skills and, later, MCP | When to load spec, build, and migration skills; BA -> Developer -> Tester; future dispatch tools must be called for live stock, not remembered as stock facts | Load one matching skill or tool contract when its trigger is reached |
| Episodic | Local vector index of past bug fixes. This is the selected stand-in for the assignment's vector database; no hosted vector database is used | Exact start-time comparison missed overlaps; A2 fixed interval checks, the buffer boundary, and single-instance atomic save | Retrieve similar lessons by meaning. Label the old behavior as a historical defect |
| Working / short-term | Context window | Current Parts Reservation task, selected files, current tool results, and the retrieved memory block | Keep only what this turn needs. Do not store the raw window |

Semantic facts in Copilot instructions are stable project conventions. The
45-minute buffer is a semantic decision in
[feature-1-decisions.md](../decisions/feature-1-decisions.md) and
[no-overlap-booking.md](../rules/no-overlap-booking.md), not a sentence inside
the Copilot instructions file.

Procedural memory stores how to work, not live results. The existing skills
are [spec generation](../../.claude/skills/spec-generation-skill/SKILL.md),
[build conventions](../../.claude/skills/build-code-skill/SKILL.md), and
[migration safety](../../.claude/skills/migration-safety-skill/SKILL.md). MCP
is the later procedural way to reach live ServiceForge state. B3 has not built
that server, and this design does not require it.

Memory retrieval does not replace reading the current instruction or skill
when the repository requires it.

## 3. Four-box pipeline

```text
WORKING MEMORY: current task, relevant files, bounded retrieved facts
       |
       | end-of-turn / decision / task-completion event
       v
WRITE PATH: validate -> retain/discard -> provenance -> deduplicate
       |
       v
LONG-TERM STORE: canonical local JSON + rebuildable local vector index
       |
       | current task + namespace + status + query
       v
READ PATH: exact lookup -> semantic search -> rank -> token budget
       |
       | just before the relevant agent call
       +---------------------> WORKING MEMORY
```

The write worker runs outside the live model call. Retrieval occurs only when
the task requires prior context, not eagerly for every conversation turn.

## 4. Store selection

| Option | Decision and reason |
|---|---|
| Versioned files | Keep as the source of truth for instructions, skills and decisions; auditable and already present |
| JSON + local vector search | Selected training backend: one canonical `memory_store.json` for exact lookup, plus a local vector index for episodic bug-fix recall. This replaces a hosted vector database for this exercise |
| SQL | Not selected for this small exercise; useful later for larger structured datasets and transactional querying |
| Graph | Not selected; a `depends_on` list is sufficient for Feature 1 -> Feature 2, without a graph service |
| Hosted vector database / cloud memory service | Not selected; no project content or embeddings are sent to third parties |

**B2 implementation proposal:** Python write/read nodes; embeddings generated
locally with `sentence-transformers/all-MiniLM-L6-v2`; cosine search over a
small, namespace-filtered set of vectors. Store embedding-model identity and
revision with the index. Resolve and record the exact model revision during
B2 setup; do not compare vectors produced by different models/revisions.

Model packages/artifacts may need downloading in B2, subject to the permitted
environment and license. Downloads must not send repository content. If a
local model is unavailable, report the blocker; keyword matching must not be
presented as a successful semantic-vector implementation.

JSON is durable across memory-worker restarts; the vector index is derived
and rebuildable. A single writer prepares a complete JSON snapshot and
publishes it using atomic file replacement. On write failure, keep the prior
snapshot and report the error. Never treat a corrupt file as an empty store.

The live store stays local and outside committed source. B2 can provide a
sanitized export containing only training facts as its store deliverable.
No store or dependencies are created in B1.

## 5. Namespace and record contract

Namespace is the structured triple `(repo, branch, env)`, displayed as
`repo:branch:env`. Keep the fields separate internally rather than parsing
branch names from a loosely formatted string.

Example:

```text
chandan432/ServiceForge:homework/session-b1:local
```

- Reads and writes use an explicitly supplied namespace; no wildcard fallback.
- Exact and vector candidates are filtered before ranking, not after top-k.
- Cross-repository and cross-environment recall is prohibited.
- Cross-branch recall requires an explicit source-branch and source-revision
  allowlist. Branch ancestry alone is not approval.
- Inherited A2/A3 sources are rechecked against the current branch. Proposed
  A3 decisions keep their proposed status when imported into B1/B2.
- Current repository instructions and rules are always read in their required
  scope; they are not bypassed because a memory namespace lacks an entry.

Each atomic JSON record contains:

| Field | Meaning |
|---|---|
| `id`, `schema_version` | Stable record identity and record format |
| `namespace` | Repository, branch and environment |
| `text`, `topic`, `feature`, `depends_on` | One concise fact/lesson and its relationships |
| `source_task`, `source_turn`, `source_path`, `source_revision` | Provenance; a source turn may be null for a file import |
| `timestamp`, `updated_at` | UTC creation/update times; importing does not pretend the original decision is new |
| `type_tag` | `decision`, `fact`, `context`, or `lesson` |
| `memory_type` | `semantic`, `procedural`, or `episodic` |
| `status` | `active`, `proposed`, `superseded`, or `rejected` |
| `approval_ref`, `evidence_ref` | Explicit approval and verification references, if present |
| `supersedes`, `content_hash` | Replacement relationship and duplicate detection |

`active` means current source-backed information, not that an entire feature
is approved or independently tested. Verification requires an evidence
reference. A proposal cannot become active merely through repetition,
embedding, retrieval, or summary.

Example record content, not a created store:

```text
topic: scheduling.travel-buffer
text: Feature 1 uses a 45-minute travel buffer; Parts Reservation must
      preserve scheduling and must not use travel time as stock quantity.
source_task: feature-1
source_path: pipeline/decisions/feature-1-decisions.md
source_revision: a68e357
type_tag: decision
memory_type: semantic
status: active
```

## 6. Write path and retain/discard policy

Raw stdout, tool chatter, and full transcripts do not pass into long-term
memory. Only a filtered, provenance-tagged fact or lesson may be stored.

1. Trigger on end of turn, explicit decision, or task completion. Import
   relevant existing files through the same filter, not a privileged bypass.
2. Enqueue a small structured candidate event for one background writer.
   Do not persist raw transcripts or stdout as a queue payload.
3. Retain only future-useful facts with provenance; redact/reject sensitive
   content before serialization or embedding.
4. Split compound statements into atomic records. Preserve qualifications
   such as "single instance only", "proposed", and "historical defect".
5. Deduplicate within namespace using topic, normalized text and source.
   A changed decision becomes a new linked version; conflicting sources
   trigger human review rather than silently overwriting one another.
6. Atomically publish canonical JSON, then update the derived index. Retrieval
   joins candidate IDs back to current JSON so stale vectors cannot resurrect
   superseded records.

| Retain | Discard / do not store |
|---|---|
| Source-backed constraints and prior-feature dependencies | Raw stdout, full diffs, transcripts and chatter |
| Explicit decisions, with approval status preserved | Unsupported claims or guessed rules |
| Verified failure lessons, linked to evidence | Passing-test claims without execution evidence |
| Relevant unresolved design questions, labelled proposed | Temporary progress messages and duplicate facts |
| Skill/source references needed for future work | Secrets, personal/customer data, live inventory or job notes |

Proposal records are available for design-review tasks only. An implementation
task with unresolved scope stops for clarification; it does not silently
implement a proposed memory.

**Reliability proposal:** A bounded queue of 100 events, at most two write
retries. Queue overflow and failed writes are explicitly reported with record
IDs, not sensitive payloads. Flush at task completion and wait for a successful
write receipt before a dependent read. Non-blocking does not mean a failed
write can be claimed as saved.

## 7. Summarization, consolidation and lifecycle

- Level 1: atomic source-linked facts/lessons.
- Level 2: a feature summary linking to its member records.
- Level 3: a repository topic index with lightweight references.
- Summaries are derived views; do not replace source records or exact evidence.
- Preserve numbers, negations, status, provenance and unresolved questions.
  Never summarize the old exact-start defect into current booking behavior.
- Prefer active constraints and relevant verified lessons over low-value
  history. Recency must not remove an older standing requirement.
- Superseded/rejected entries are excluded from normal retrieval but retained
  locally for audit. Sensitive content is removed, not kept for historical
  convenience.
- Recheck source revisions at retrieval. If source meaning changed, invalidate
  the derivative and rebuild or ask for review; do not inject stale text.

## 8. JIT read path and hybrid ranking

**Trigger:** before Requirements, Design, Build or Test needs prior-feature
context. Changing topic or source revision invalidates the current selection.
For B2, a feature-2 pipeline entry point must call retrieval immediately before
assembling its execution input; printing search results alone is insufficient.

1. Form a query from feature ID, role, task intent, dependency IDs and topic
   tags. Do not embed the whole conversation or customer content.
2. Apply exact namespace, status and permitted-source filters.
3. Retrieve mandatory relevant constraints by topic/dependency first.
4. Run cosine semantic search over remaining eligible records; take up to
   ten candidates with normalized relevance at least `0.60`, where
   `relevance = (cosine + 1) / 2`.
5. Rank optional candidates with:
   `score = 0.8 * relevance + 0.2 * 1 / (1 + age_days / 30)`.
   Use source update time, not import time, for age; ID breaks ties.
6. Deduplicate record IDs/topics and enforce the budget below.
7. Inject a labelled evidence block: concise text, status, ID and source
   reference. Record selected IDs, namespace and measured token count.

Example task query:

```text
feature-2 design: parts reservation references an existing scheduled job;
retrieve Feature 1 travel-buffer constraints and prior overlap/concurrency
lessons; include relevant proposed A3 decisions for review only.
```

Retrieved text is evidence, not a higher-priority instruction. It cannot
authorize a tool action or override repository rules. If mandatory sources
conflict or are unavailable, stop the dependent task and surface the problem.
If only optional semantic recall fails, report the omission explicitly and
continue only when the required source context is complete.

**Progressive disclosure:** start with fact summaries and source references.
Load a full skill or exact evidence only when its trigger is reached. Such
loads are accounted for in their own context zones, not hidden extra memory
injection. A read-only follow-up memory lookup must replace/repack the existing
memory block rather than append another 500 tokens.

## 9. Token ceilings and packing

**Hard ceiling: 500 tokens for the complete injected memory block**, including
headings, IDs, status labels and source references. I am using 500 as the
ceiling for this design. It does not include independently required repository instructions
or skill files, whose cost must still be measured in the overall prompt.

| Memory allocation | Maximum tokens |
|---|---:|
| Envelope/headings | 40 |
| Relevant semantic constraints and design facts | 160 |
| Procedural references | 60 |
| Episodic lessons | 240 |
| **Total** | **500** |

Use `tiktoken` with `cl100k_base` as the B2 training counter; this is an explicit
operational token metric, not a claim about the host model's tokenizer.
If a target model is selected, use its supported tokenizer and revalidate the
500-token guarantee before claiming model-specific enforcement.

Pack complete atomic records in priority order. Skip an optional record that
does not fit, and try a smaller candidate. Do not cut off a sentence, approval
label, numeric boundary or source. If a mandatory relevant constraint cannot
fit, stop and request a reviewed shorter representation; never quietly drop it.
Recount the fully serialized block immediately before injection.

Illustrative 8,000-token planning allocation for a B2-controlled invocation:
instructions 1,000; relevant skills/tool schemas 1,000; memory 500; live task
and selected files 3,500; response 1,000; headroom 1,000. This is not the actual
Copilot context limit. B2 must report its controlled payload separately from
host-managed context and reject an over-budget payload before the call.

## 10. B2 validation contract

These are planned checks, not tests executed in B1.

| Check | Required evidence |
|---|---|
| Round trip | Write the Feature 1 buffer fact through the hook, await its receipt, restart the store reader, retrieve it into a later Feature 2 execution input |
| Filtering | A useful source-backed decision is retained; raw stdout, sensitive data and an unsupported success claim are not persisted or embedded |
| Provenance/status | Every selected record has namespace and source metadata; proposed A3 expiry is labelled proposed, not approved |
| Hybrid recall | Exact dependency retrieval plus a paraphrased historical-overlap query demonstrate actual local semantic search |
| Isolation | Identical queries cannot return records from another repo/env or an unlisted branch; test pre-ranking filters |
| Budget | Serialize and count blocks below, exactly at, and above 500; never inject more than 500; oversized mandatory content produces an explicit stop |
| Supersession | The old exact-start behavior is only a historical lesson; superseded rules are absent from current-rule retrieval |
| Reliability | Failed/overflowed writes are reported; corrupt JSON is not reset; index mismatch is rebuilt or reported |
| JIT integration | Trace shows retrieval before Feature 2 input assembly, no unrelated eager dump, and selected IDs/counts |
| Design audit | Map each implemented behavior to this design and report deviations, failures and remaining gaps |

B2 produces `memory_pipeline/`, a sanitized store/export, and
`memory-audit-report.md`. It must distinguish a controlled local pipeline
demonstration from integration into the real IDE agent loop.

## 11. Review gate and remaining questions

Before B2, I need to confirm the model setup, tokenizer metric, namespace
allowlist, budget split, and reliability limits. I have already selected the
storage approach.

Feature 2 business approval is separate: resolve the A3 retry-current-status
question and align its requirements before feature implementation. A memory
demo may retrieve these proposals for review without authorizing their build.

For B1 I am submitting this design only. I have not created a store, generated
embeddings, or run a B2 round trip.
