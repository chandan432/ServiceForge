---
name: e2-complexity-routing
description: Use for E2 Step 2 (plan). Score every module on six dimensions, route each to exactly one of six conversion modes with published reasoning, order the work by dependency, and write the routing table, modernization plan, task backlog, risk register and token-spend forecast. Required headings and a self-check included.
---

# E2 Step 2: complexity routing, plan, backlog, risks

Shared evidence rules: `.claude/skills/re-evidence-discipline/SKILL.md`. Paths and gates: `modernization/README.md`. Input: the approved `target/target-architecture.md` (cite it, never reopen it).
This step is single-pass and **counted, not scored**: the orchestrator runs `node scripts/re/e2-checks.mjs plan` and re-dispatches you at most once with the specific gap. A gap you cannot close is logged under Known Gaps in the plan. A gap recorded honestly beats a loop that never converges.

## Step 0 (mandatory, before any reasoning)

Run `node scripts/re/module-scores.mjs`, then read `modernization/target/module-scores-raw.md` and `.json`. **The module list in that file is the routing denominator.** It also gives four of the six dimensions. Do not re-score them from memory; you may override the behavioural-complexity proxy, but you must say so and say why.

## The six dimensions (1 to 5 each, total 6 to 30; higher = harder or riskier)

| Dimension | Source | Who fills it |
|---|---|---|
| Coupling / fan-in-out | cross-module edges, percentile-bucketed | `module-scores-raw` |
| Test coverage today | files referenced by tests (a name-match approximation) | `module-scores-raw` |
| Behavioural complexity | proxy from lines and branch density | `module-scores-raw`; you confirm or override and say which |
| Compliance sensitivity | 5 if any module file is in a PII flow, else 1 | `module-scores-raw` |
| Framework gap | how far the legacy framework is from the target stack | **you**, from `target-architecture.md` §4 |
| NFR criticality | how critical the NFR budgets of this module are | **you**, from `target-architecture.md` §6 |

Never leave a dimension blank. A row with a blank dimension reads as authoritative when it is not and is **not published**.

## The six modes and the rule, applied in order

Modes: **Automated transform**, **Rewrite**, **Strangler**, **Lift-and-shift**, **Rewrite with compliance review**, **Exclude or defer**.

1. The module is on the dead-code exclusion list (`analyse/dead-code-analysis.md`) -> **Exclude or defer**, and stop.
2. Compliance sensitivity is 5 -> **Rewrite with compliance review**.
3. Otherwise the **least disruptive** mode the scores allow.

Do not default everything to Rewrite: the mode is a conclusion the scores force, not a preference you bring. Publish the six scores beside the mode and one to three sentences of per-dimension reasoning. Strangler needs its facade and feature flags in place before dependents convert.

## `modernization/target/complexity-routing-table.md`

```
Required headings (complexity-routing-table.md)
## Routing table
## Feature to module map
## Conversion order
```

- **Routing table** columns, exactly these headers: `Module | Coupling | Test coverage | Behavioural complexity | Compliance | Framework gap | NFR criticality | Total | Mode | Reasoning`. One row per module of the denominator, **exactly once**, module id verbatim in backticks (no drops, no duplicates, no extras).
- **Feature to module map** columns: `Feature | Module(s)`. One row per feature of `specify/functional-requirements.md` (`F-<n>` or `Feature <n>`); module ids verbatim. The catalog holds features, the table holds modules, and membership connects them. A feature traceable to nothing is scope that will be dropped.
- **Conversion order**: shared and core modules first, then low-risk transforms; facades before dependents; state what happens if one module slips a sprint.

## The other four documents

```
Required headings (modernization-plan.md)
## Migration strategy
## EPIC structure
## Sprint plan
## Known gaps
```

EPICs are created here (E1 produced no backlog). Sprint plan respects the conversion order.

```
Required headings (task-backlog.md)
## Task backlog
```

One table, columns: `Id | EPIC | Modules | Depends on | Milestone | Estimate | Acceptance criterion | Evidence`. Ids are `T-nn`. **Every task carries an AC id** (`AC-<n>.<m>` reused verbatim from E1, or `T-AC-<n>` for a target-only criterion) **and an evidence link** (a `path:Lstart-Lend` citation or an E1 document path). A task with an estimate and no evidence link is untraceable and is not published. Estimates are relative (S/M/L) and labelled as such.

```
Required headings (risk-register.md)
## Risk register
```

Columns: `Id | Risk | Category | Severity | Affected module | Action | Owner role`. The action must be **concrete** (what will be done, by whom, by when in the plan), not a restatement of the risk. Carry the unresolved security findings and any `NEEDS-EVIDENCE` NFRs in as risks.

```
Required headings (token-spend-forecast.md)
## Forecast
```

Per-module token ceilings, cache targets and batch groupings. **State the formula in the document and label every figure illustrative.** Do not present it as a measurement.

## Self-check

- [ ] I ran `module-scores.mjs`; the routing table has every module exactly once and no extra.
- [ ] No dimension is blank; framework gap and NFR criticality are filled from §4 and §6 and cited.
- [ ] Every excluded module is on the exclusion list; every compliance-5 module is routed to rewrite with compliance review.
- [ ] I did not route everything to Rewrite; the scores beside each mode justify it.
- [ ] Every feature maps to at least one module; every task has an AC id and an evidence link.
- [ ] Every risk has a concrete action and an owner role.
- [ ] The forecast states its formula and says illustrative.
- [ ] I ran `node scripts/re/e2-checks.mjs plan` and either fixed what it printed or logged it under Known gaps.
