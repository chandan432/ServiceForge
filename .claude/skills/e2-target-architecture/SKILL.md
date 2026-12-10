---
name: e2-target-architecture
description: Use for E2 Step 1 (target design). Write target-architecture.md in nine sections, c4-target-state.md with a traceability table per diagram, user preferences and guardrails, and classify every claim as Confirmed fact, Target intention or ASSUMPTION. Includes the prerequisite gate on E1's package and the per-component NFR budget rules. Required headings and a self-check included.
---

# E2 Step 1: target architecture and C4 views

Shared evidence rules: `.claude/skills/re-evidence-discipline/SKILL.md`. Artifact paths and gates: `modernization/README.md`. ADR format: `.claude/skills/e2-adr-writing/SKILL.md`.
E1 recovered facts; E2 makes decisions. A target component has no legacy line to cite, so it must still trace to an E1 fact, an enterprise guideline or an explicit user preference. Never to invention.

## 0. Prerequisite gate (before anything else)

Check each input exists, is non-empty and carries its required state. If any fails, **halt and name it**. Nothing is inferred and nothing is backfilled.

| Input | Required state |
|---|---|
| `modernization/specify/functional-requirements.md` | present, ACs with ids `AC-<n>.<m>`, source references |
| `modernization/scan/nfr-baseline.md`, `compliance-map.md` | `Status: locked` and listed in `modernization/gates/locks.json` (the compliance map present even if empty) |
| `modernization/analyse/code-graph.md` + `dead-code-analysis.md` | present, evidence tier declared |
| `modernization/document/test-baseline/regression-baseline.md` | `Status: locked` and listed in `gates/locks.json` |
| `modernization/gates/architecture-gate.md` | recorded as signed off by a person (`APPROVED` written by the runner, never by an agent) |

## 1. Guardrails and preferences (write before the design)

- `modernization/target/user-preferences.md`: target stack, hosting and constraints the client fixed. Captured explicitly (from the orchestrator's brief), never assumed. If none were supplied, say so; do not make one up.
- `modernization/target/guardrails.md`: if enterprise guidelines exist (a path given by the orchestrator), their contents are **binding constraints**; check the design against them section by section; never invent guideline content and present it as sourced.
  If none exist, the orchestrator asks once (inline, a path, or decline). On decline, use exactly five generic guardrails, **each tagged `ASSUMPTION`**: layering, dependency direction, secrets, observability, versioning. State prominently, in §2 and in your hand-off, that the guardrails are generic.
- Conflicts are **surfaced, not resolved silently**: prefer the guardrail when it is a hard organisational rule, prefer the preference when the guardrail is a soft default, and say which case applies in §8.

## 2. The three-way classification (every claim carries one tag)

| Tag | Meaning | Citation |
|---|---|---|
| `Confirmed fact` | true of the legacy system | cite an E1 document (`modernization/<phase>/<file>.md`, section) or `path:Lstart-Lend` |
| `Target intention` | a to-be decision | none expected; do not manufacture one |
| `ASSUMPTION` | a gap in the inputs | marked, carried forward to §8 |

An assumption labelled a confirmed fact is `INCORRECT`, not weak. Put the tag in a column or in square brackets at the start of the sentence.

## 3. `modernization/target/target-architecture.md`

Nine sections, in this order, with these exact headings (the runner and `e2-checks.mjs architecture` match on the number).

```
Required headings (target-architecture.md)
## 1. Purpose and Summary
## 2. Scope and Constraints
## 3. Target Context and Boundaries
## 4. Target Containers
## 5. Cross-Cutting Concerns
## 6. NFR Budgets
## 7. Compliance and Data
## 8. Conflicts and Open Assumptions
## 9. Traceability and Classification
```

- **§2 Scope and Constraints** must declare three provenance facts, each on its own line: **Graph tier** (which evidence tier E1's code graph used: `tier-1` AST or a fallback), **Skill file** (the skill files this design followed, by path), **Guidelines** (supplied, or generic and tagged ASSUMPTION). Silence about how well grounded the design is is the failure to avoid. Also list the E1 inputs consumed and the user preferences.
- **§3** states actors, externals and the boundary; legacy integrations that survive conversion; anything new is new scope and argued. Place boundaries where coupling is weakest in `analyse/code-graph.md` (cite the module edges); high-coupling symbols are the evidence for a split.
- **§4 Target Containers**: one row or subsection per deployable unit with **responsibility, owned data, technology choice with rationale, and the exact build, lint and test commands**. A container with no commands fails (the build stage would guess). Container names here are the canonical names: the C4 views and the ADR log must use them verbatim.
- **§5 Cross-Cutting**: every finding inherited from `scan/cve-sast-secrets-report.md` addressed by id or row, with a decision. A known CVE carried forward as a neutral decision is the failure to avoid. Cover security, observability, error handling, configuration, versioning.
- **§6 NFR Budgets**: **allocated per component, not system-wide**, and **every entry of `scan/nfr-baseline.md` appears** (match by its `NFR-nn` id) with its marker intact. A baseline value `NEEDS-EVIDENCE` stays `NEEDS-EVIDENCE` and gets a **relative** budget ("no slower than the legacy measurement", "measure first") that keeps the marker. Never write a latency, throughput or availability number that the baseline does not hold. Writing one to clear a MISSING finding is the likeliest false pass in this stage.
- **§7 Compliance and Data**: per scoped service, **isolation, data residency and the PII-handling pattern**, for **every flow in `scan/compliance-map.md`** (match by its flow id). "Handled generically by the platform" is not sufficient. Each flow row says where PII is captured, stored, transmitted and how it is isolated, and names the test that will prove it (E2 S3 owns the test).
- **§8 Conflicts and Open Assumptions**: the surfaced-conflicts list (guardrail versus preference, guideline versus baseline), every open `ASSUMPTION`, and the agent's own rubric score with the weakest section named.
- **§9 Traceability and Classification**: (a) a **Feature coverage** table, one row per feature in `specify/functional-requirements.md` (`F-<n>` or `Feature <n>`), naming the target container that addresses it; (b) a count of claims by classification.

## 4. `modernization/target/c4-target-state.md`

Level 1 System Context, Level 2 Containers, Level 3 Components, each a diagram followed by a **traceability table**.

```
Required headings (c4-target-state.md)
## Level 1: System Context
## Level 2: Containers
## Level 3: Components
```

- Render diagrams as Mermaid (` ```mermaid `) from the same model as §3 and §4. L2 shows each deployable unit, its technology, its owned data and **the protocol on each arrow**, not just arrows. L3 shows the internals a developer will build against and where each legacy module lands.
- Each traceability table has columns `Target element | Legacy counterpart | Evidence | Classification`. An element with **no legacy counterpart is new scope**: say `New scope` and argue it in one sentence. Do not quietly draw it in.
- Naming must be identical to §4 and to `adr-log.md`. A component named differently across the three files is `INCORRECT` (a hard fail).

## 5. Revision mode

When the orchestrator passes a `design-validator` report: read only its fixable findings, change only those claims in the named artifact, never regenerate, re-verify each changed claim, and report findings marked `fixable: human` back without papering over them. Expect iteration 1 to be rejected. Each round of human changes at the gate resets the iteration count.

## Self-check (run before reporting done)

- [ ] Prerequisite gate passed, or the missing input is named and I stopped.
- [ ] `target-architecture.md` has the nine headings, in order, written in this invocation.
- [ ] §2 declares graph tier, skill file and guidelines status on separate lines.
- [ ] §4 gives build, lint and test commands for every container.
- [ ] Every `NFR-nn` of the baseline is in §6, markers intact, and I wrote no number the baseline does not hold.
- [ ] Every compliance-map flow has an isolation design in §7.
- [ ] Every feature of the catalog is in the §9 coverage table.
- [ ] Every inherited security finding is addressed in §5.
- [ ] Container and component names are identical across §4, the C4 file and the ADR log.
- [ ] Every claim is classified; I labelled no assumption as a fact.
- [ ] Generic guardrails (if used) are tagged ASSUMPTION and stated prominently.
- [ ] I ran `node scripts/re/e2-checks.mjs architecture` and addressed what it printed.
