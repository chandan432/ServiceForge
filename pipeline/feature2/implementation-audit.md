# Phase 5 implementation exercise: deviation audit

**Verdict: pass for the scoped exercise (native rerun, see the first section).**
The first attempt below used a general-purpose subagent and was judged "needs
rework" because it did not prove a native custom-agent invocation. The rerun
invoked the named `isolated-reservation-implementer` agent natively through
GitHub Copilot CLI, produced the committed code, kept a full transcript, and
passed an automated zero-deviation audit. It remains a decision-only component
of T-03, not the complete backend implementation. No application behavior was
changed.

## Native rerun (Copilot CLI, pipeline runner)

**Invocation.** `node pipeline/runner/run.mjs --pipeline implementer-exercise`
created an isolated Git worktree, deleted the two exercise files so nothing
could be rubber-stamped, and ran
`copilot -p … --agent isolated-reservation-implementer` with only `view`,
`grep`, `glob`, `create` and `edit` available, writes allowed only under
`pipeline/feature2/exercise/`, the repository secrets hook active, and limits of
3 attempts, 900 s, 1.5 M tokens, 120 AI credits and 40 model calls. Evidence:
[prompt](exercise/native-run/prompt.md),
[full transcript](exercise/native-run/transcript.md),
[test output](exercise/native-run/test-output.txt),
[run report](exercise/native-run/run-report.md). The agent read the brief and
the ADR, searched for T-03, and wrote the two files; it ran no commands.

**Result.** First attempt passed (no redirection needed): 3 model calls,
56,325 tokens, 9.0 AI credits, 30 s. The committed
[ReservationDecision.java](exercise/ReservationDecision.java) and
[ReservationDecisionTest.java](exercise/ReservationDecisionTest.java) are that
run's output, unchanged; 15 test cases pass.

**Traceability (agent's own list, checked against the inputs).**

| Produced element | Traces to | Check |
|---|---|---|
| `Result { ELIGIBLE, JOB_NOT_SCHEDULED, INSUFFICIENT_STOCK }` | Brief, "Exercise-only interface" | Exact names; no extra outcome (runner rejects BACKORDER/PARTIAL/WAITLIST) |
| `Snapshot.isScheduledJob(long)`, `Snapshot.availableQuantity(String)` | Brief interface; ADR Context (job must be scheduled) | Signatures matched by the runner's interface regexes |
| `decide(Snapshot, long, String, int)` validation | Brief rejection list; ADR Protected operation "validate before mutation" | Null snapshot, nonpositive job ID, blank SKU, nonpositive quantity, negative stock |
| Job check, then stock check; `available >= quantity` | ADR Protected operation ("check job eligibility and available stock"); brief "Exact stock is sufficient" | Exact-stock test present |
| Lookup exceptions propagate | Brief "Lookup failures must propagate" | Two propagation tests |
| No mutation, locking, I/O, travel buffer | Brief scope; ADR (caller holds the lock) | Runner forbids I/O, network, `Thread`/locks, travel-buffer terms |

**Deviation found — design silence, flagged rather than invented.** The agent
reported that the inputs do not say which check runs first when the job is
unscheduled *and* stock is short. It chose job-first (following the ADR's word
order) and disclosed the consequence: for an unscheduled job the stock lookup
is skipped, so a negative stock snapshot is not validated in that case. This is
a design gap, not scope creep: an ADR note should state the check order and
whether snapshot validation is unconditional.

**Automated guardrail check (what was verified, not "looked fine").**
- Scope: `git diff` of the worktree contained only the two exercise files.
- Content: regex checks for network/file I/O, threads/locks, travel-buffer
  terms, invented outcomes and credential-like literals — none found.
- Native secrets hook: both `create` calls were scanned before writing
  (decision `no-objection`), recorded in the run folder.
- Tools: `bash` was unavailable to the agent (transcript lists it as
  disabled), so no destructive or network operation was possible.

**Hand-off verdict.** Clean hand-off for the scoped component; the one design
gap above should be resolved by a short ADR addendum before the full T-03
build relies on this decision order.

## First attempt (general-purpose subagent, superseded)

### Traceability

| Exercise output | Source | Assessment |
|---|---|---|
| Scheduled-job and available-stock decision | [ADR](../feature-2-planning/architecture-adr.md), Context and Protected operation; [plan](../feature-2-planning/implementation-plan.md), T-03 | Implements a narrow decision component only, not the mutation. |
| Exact-stock success | [Feature 2 spec](../features/feature-2-parts-reservation.md), Definition of Done | Explicit test covers equality. |
| Positive input and invalid snapshot rejection | [Exercise brief](implementation-exercise.md), Exercise-only interface | Validation exception and negative-snapshot handling are exercise harness choices, not an asserted ADR-prescribed API. |
| `Snapshot`, enum, public nested types, and method names | [Exercise brief](implementation-exercise.md), Exercise-only interface | Java naming and interface shape are not specified by the ADR; nested types were chosen by the agent. These are deviations from strict line-by-line ADR traceability and require explicit acceptance as harness details. |
| No mutation | [ADR](../feature-2-planning/architecture-adr.md), Protected operation | The real operation must validate, prepare, and publish under a shared lock. This exercise cannot demonstrate the lock, atomic publication, or last-unit race. |
| Executable checks | [Exercise brief](implementation-exercise.md) | Checks exercise behavior only, not the actual application or its REST contract. |

The brief explicitly excludes request-ID persistence, locking, expiry,
confirmation, release, and scheduling. That limitation is deliberate and
means no full T-03 or production readiness claim is justified.

### Invocation evidence

On this run the `general-purpose` subagent was started with this exact task
prompt:

> Perform the explicitly requested Module C implementation-agent exercise. First
> read and follow `.github/agents/implementer.agent.md` and
> `pipeline/feature2/implementation-exercise.md`, including the named ADR and
> T-03 plan. This invocation is the equivalent agent run: use the agent
> definition as your role. Implement only its two named standalone Java
> exercise files and run the specified compile/test with Java 17+ (if needed
> inspect available local Java, such as /tmp/serviceforge-jdk17). Do not edit
> any other files, commit, push, access network, or modify application code.
> If a necessary business rule is underspecified, stop rather than inventing
> it. Return your actual actions, test command/output, assumptions, and an
> exact report suitable as evidence; do not claim independent agent registration.

The returned report stated:

> Implemented only the two exercise files:
>
> - `pipeline/feature2/exercise/ReservationDecision.java`
> - `pipeline/feature2/exercise/ReservationDecisionTest.java`
>
> The decision validates inputs, checks scheduling before stock, allows exact
> stock, rejects negative stock, and lets lookup failures propagate. The
> executable tests cover the requested cases.
>
> **Verification:** Could not compile or run the tests. `java -version` and
> `javac -version` both reported: “Unable to locate a Java Runtime.” No local
> JDK was found, including `/tmp/serviceforge-jdk17`. The requested compile/test
> commands were therefore not run.
>
> **Assumption:** `Snapshot` and `Decision` are public nested types on
> `ReservationDecision`; the brief does not specify their top-level layout.
> No other files were changed, and I did not claim independent agent
> registration.

This is the invocation prompt and returned result, not a full transcript of the
subagent's individual tool calls. Do not treat it as evidence of a native
custom-agent invocation or of a full transcript.

### Subsequent verification

The orchestrator separately downloaded a local Temurin JDK 17 after confirming
the compiler was unavailable, then ran the exercise commands in
[implementation-exercise.md](implementation-exercise.md). Actual output:

```text
openjdk version "17.0.21.1" 2026-11-17
All ReservationDecision tests passed.
```

The original subagent did not run these tests. The checks are not a substitute
for C1's Feature 2 acceptance-criteria mapping and application suite.

### Guardrails reviewed

- The two exercise Java files were read: they contain synthetic part/job
  examples, no apparent credentials or real personal data, and no filesystem,
  network, or subprocess operations. This is a manual review, not a
  comprehensive secret scan.
- The subagent reported no application changes, Git operations, or
  destructive operations. Its detailed tool transcript was not captured here,
  so that statement has not been independently verified from a full trace.
- Existing unrelated uncommitted files were left untouched. Nothing in this
  exercise claims to verify the real application's atomicity or approval gate.
