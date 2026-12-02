# Phase 5 implementation exercise: deviation audit

**Verdict: needs rework for assignment completion.** The isolated decision code
passes its local executable checks, but this was an adapted exercise, not the
complete T-03 backend implementation. The actual run used a general-purpose
subagent instructed to read the new agent definition; it did not demonstrate
that VS Code discovered or invoked the named custom agent. A native custom-agent
run and its full invocation transcript are still needed to meet that part of
the assignment. No application behavior was changed.

## Traceability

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

## Invocation evidence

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

## Subsequent verification

The orchestrator separately downloaded a local Temurin JDK 17 after confirming
the compiler was unavailable, then ran the exercise commands in
[implementation-exercise.md](implementation-exercise.md). Actual output:

```text
openjdk version "17.0.21.1" 2026-11-17
All ReservationDecision tests passed.
```

The original subagent did not run these tests. The checks are not a substitute
for C1's Feature 2 acceptance-criteria mapping and application suite.

## Guardrails reviewed

- The two exercise Java files were read: they contain synthetic part/job
  examples, no apparent credentials or real personal data, and no filesystem,
  network, or subprocess operations. This is a manual review, not a
  comprehensive secret scan.
- The subagent reported no application changes, Git operations, or
  destructive operations. Its detailed tool transcript was not captured here,
  so that statement has not been independently verified from a full trace.
- Existing unrelated uncommitted files were left untouched. Nothing in this
  exercise claims to verify the real application's atomicity or approval gate.
