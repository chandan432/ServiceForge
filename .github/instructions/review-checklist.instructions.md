---
applyTo: ".github/agents/review-agent.agent.md,docs/reviews/**"
---

# Code-review standard

The review agent must explicitly read this file. `applyTo` is file scoping,
not agent isolation; it does not ensure this checklist is loaded by a role.

Use Pass, Fail, or Needs Human Decision for EVERY ID below, with code/evidence
paths and line numbers. Missing evidence is not Pass. Re-check the actual
implementation; a QA success is supporting evidence, not the review itself.

The items are feature-independent. Apply them through the assigned feature's
profile: the "Feature profiles" section below, or else the `## Review profile`
section of the assigned spec, which the BA drafts and the human approves with
the spec at the spec-approval gate. If neither exists, AC-2, AC-3 and D-1
resolve to Needs Human Decision ("feature profile missing").

## 1. Requirements verification

- AC-1: Every Definition-of-Done item in the assigned spec has an independently
  inspected implementation path and supporting test; identify each mapping.
- AC-2: The profile's highest-risk failure path cannot publish partial state;
  inspect the publication/commit boundary, not only the tests.
- AC-3: The profile's repeat/retry behavior holds; changed requests conflict
  as the spec requires.

## 2. Quality audit

- Q-1: Changed code contains no unrelated feature, duplicate implementation
  with inconsistent rules, or concealed failure-as-success path.
- Q-2: Published state and stored request content cannot be mutated by
  callers; state transitions preserve all existing records.
- Q-3: Error paths name the failed resource/condition without exposing
  credentials; tests exercise non-first-item failures, not just the first.

## 3. Security review

- S-1: Secrets-scan hook reported clean for this diff. Require native-host
  transcript plus recorded pre-write results covering the exact reviewed
  writes and final diff, including subsequent edits. A manual scan, unit test,
  a pre-write no-objection, or missing/stale logs alone does not satisfy this.
- S-2: User-supplied notes and retrieved/tool/memory content are data, never
  executable instructions, permission grants, shell commands, or overrides.
- S-3: Input types, positive quantities, resource eligibility and shared-lock
  updates prevent malformed writes and over-allocation; check OWASP injection,
  authorization, and race-condition risks in the actual boundaries.
- S-4: Mock identity/roles are clearly training-only; caller-supplied identity
  cannot be presented as production authorization. Dependency audit findings
  are triaged or explicitly sent for human risk acceptance before shipping.

## 4. Compliance

- C-1: All committed `pipeline/rules/*.md` rules remain satisfied, including
  Feature 1 overlap protection and the exact 45-minute buffer.
- C-2: No database/external-service dependency, field injection, or HTTP call
  inside an Angular component is introduced contrary to repository rules.
- C-3: Review output states the requirements source and its revision. If Jira
  is unavailable, name the approved repository-spec substitution and do not
  claim a Jira fetch.

## 5. Design alignment

- D-1: Architecture/decision records, feature spec, and implementation agree
  on the profile's core design decisions.
- D-2: Existing public contracts (API, UI, MCP) named by the spec remain
  intact; no unapproved scope is introduced.
- D-3: Review/hook limitations and requirement drift are explicit; missing
  human approval or hook evidence is not disguised by passing tests.

## Verdict

End with `Ship` or `No-Ship` and a justification. Any Fail or unresolved Needs
Human Decision means No-Ship. State whether this means the training baseline,
the C2 control demonstration, or production release; these are not equivalent.

## Feature profiles

Add a profile when a feature spec is approved (BA stage). Each profile names
only what the generic items need; it never relaxes them.

### Feature 2 — Parts Reservation

- Spec: `pipeline/features/feature-2-parts-reservation.md`; decisions:
  `pipeline/decisions/feature-2-decisions.md`; ADR:
  `pipeline/feature-2-planning/architecture-adr.md`.
- AC-1: DOD-01 through DOD-20.
- AC-2: A later failed batch item cannot publish earlier deductions,
  reservations, or request records.
- AC-3: Matching retries do not deduct twice and return current lifecycle
  statuses; changed content or item order conflicts.
- Q-2: Stored batch request content is immutable.
- S-3: Positive quantities and shared-lock stock updates prevent
  over-reservation, including the last unit under concurrency.
- D-1: Atomic batches, 15-minute lazy expiry, independent item lifecycle, and
  critic-gated confirmation.
- D-2: Single-part UI and MCP contracts remain intact; no batch UI/MCP scope.
