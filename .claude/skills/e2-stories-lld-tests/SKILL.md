---
name: e2-stories-lld-tests
description: Use for E2 Step 3. Turn the approved architecture and routed plan into feature stories, one low-level design per routed module, behavioural test scenarios (one file per capability, anchored to the E1 baseline), a target test strategy with the equivalence harness, an AC coverage self-check and a traceability note. Required headings and a self-check included.
---

# E2 Step 3: stories, low-level design, test design

Shared evidence rules: `.claude/skills/re-evidence-discipline/SKILL.md`. Paths and gates: `modernization/README.md`. Inputs: approved `target-architecture.md`, `adr-log.md`, `complexity-routing-table.md`, `task-backlog.md`, E1 `functional-requirements.md` and the locked `regression-baseline.md`. Cite them; do not reopen them.
The last translation: produce artifacts a build pipeline can consume without asking a question. This step is single-pass and counted; the orchestrator runs `node scripts/re/e2-checks.mjs stories` and may re-dispatch you once with the specific gap.

## Reuse E1's ids, never invent

- AC ids from E1 are reused **verbatim** (`AC-3.2`). A new acceptance criterion that exists only in the target is prefixed `T-AC-` (`T-AC-1`) and defined where first used. A fabricated AC id (one that is neither in E1's set nor a `T-AC-` you defined) is fixed, not explained.
- Every story names the module(s), tasks, AC ids and evidence it comes from. No story without a traceable origin.

## `modernization/target/feature-stories.md`

```
Required headings (feature-stories.md)
## Stories
```

One table or subsection per story with: `Id` (`S-nn`), `EPIC`, `Tasks covered` (`T-nn`), `Modules` (verbatim module ids), `Story` ("As a ... I can ... so that ..."), `Acceptance criteria` (AC ids), `Evidence` (`path:L` or an E1 document). Business language, no layer names.

## `modernization/target/lld-specs/<module-slug>.md` (one per routing-table module)

The routing table is the denominator. `<module-slug>` is the module id lowercased with every run of non-alphanumeric characters replaced by `-` (`com.serviceforge.service` -> `com-serviceforge-service`).

```
Required headings (each lld-spec)
## Responsibilities
## API surface
## Data ownership
## Internals
## Integration
```

Conform to `target-architecture.md` §4 (container, technology, commands). **A named pattern is not a design:** specify classes, signatures, validation, error contract and concurrency behaviour, tracing each to an E1 fact or an ADR. The mode chosen in the routing table decides the shape (a strangler module specifies its facade and flag; an excluded module's spec says it is excluded and why).

## `modernization/target/behavioral-test-scenarios/<capability>.md` (one file per capability)

A single combined file **breaks the coverage check**. One file per capability (for example `reserve-part.md`, `technician-availability.md`).

```
Required headings (each scenario file)
## Scenarios
```

Each scenario: `Id`, `Given / When / Then`, `ACs covered` (ids), and the **parity anchor**: the E1 baseline entry it matches (an id or test name from `document/test-baseline/regression-baseline.md`) plus the existing probe being ported. E1's scenarios test the legacy system and feed the baseline; E2's test the target. Cite E1's set, never restate or overwrite it.

## `modernization/target/target-test-strategy.md`

```
Required headings (target-test-strategy.md)
## Equivalence harness
## Reuse assessment
## NFR test plan
## Compliance test plan
```

- **Equivalence harness**: how the same inputs run against legacy and target and outputs are compared; the only mechanism that answers "does the converted system still do what the legacy one did?".
- **NFR test plan**: for an NFR with a number, a named test and the threshold. For one marked `NEEDS-EVIDENCE`, name the test **and the measurement that must set the threshold**; do not invent a pass threshold. The marker travels forward.
- **Compliance test plan**: every obligation in `scan/compliance-map.md` gets a named test and a threshold; the §7 isolation designs are tested, not assumed. An untested obligation is an unowned risk.
- Cite the specific probes ("a named pattern is not a design").

## `ac-coverage-check.md` and `traceability-note.md`

```
Required headings (ac-coverage-check.md)
## Coverage
## Uncovered acceptance criteria
```
Run `node scripts/re/e2-checks.mjs stories` and paste its numbers. The check is non-blocking by design, but **every uncovered criterion is listed by id**. Reporting a gap is allowed; summarising it away is not.

```
Required headings (traceability-note.md)
## Chain
## Where it breaks
```
Trace the chain **legacy file -> feature -> AC -> module -> task -> story -> scenario** for at least three features, each link a document that names the one before it. List every break (a feature that maps to no routed module, a task with no evidence link, a story whose AC exists nowhere in E1).

## Classification

Tag target-only statements `Target intention` (no citation expected) and gaps `ASSUMPTION`. Do not manufacture a legacy citation for a target decision to satisfy the evidence rule: the classification exists so you never have to.

## Self-check

- [ ] Every AC id in my stories exists in E1 `functional-requirements.md`, or is a defined `T-AC-` id.
- [ ] One lld-spec per routing-table module, using the slug rule, with the five headings.
- [ ] One scenario file per capability; each scenario names ACs and a baseline anchor.
- [ ] No invented NFR threshold; every `NEEDS-EVIDENCE` NFR has a named test and the measurement that sets its threshold.
- [ ] `ac-coverage-check.md` lists every uncovered AC id.
- [ ] The traceability note shows the full chain for at least three features and lists the breaks.
- [ ] I ran `node scripts/re/e2-checks.mjs stories` and recorded what it printed.
