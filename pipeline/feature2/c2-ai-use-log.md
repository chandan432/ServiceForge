# C2 AI-use log and reflection

## Scope and approvals

The learner requested C2 implementation and selected a separate
`homework/session-c2` branch, Copilot-native artifacts, and the committed
Feature 2 spec instead of unavailable Jira. No production application changes,
dependency upgrades, commit, push, or mentor approval are claimed.

## Assistance used

The orchestrating AI assistant read the C2 handout and repository conventions,
checked official Copilot hook documentation, and implemented:

- Project-standard registration and the five-area, sixteen-item checklist.
- A read/search-only reviewer definition and explicit QA -> review -> PR gate.
- A Node pre-write secrets hook, configuration, and four focused tests.
- An unapplied synthetic stock-guard violation and native-host runbook.

One separate built-in `code-review` invocation received the checklist,
repository context, C1 baseline/base revisions, and synthetic patch. It returned
two reports. The orchestrator saved both unchanged; the reviewer did not write
files or execute the scanner. This fallback is not the named native reviewer.

Validation used local Node tests, syntax/configuration checks, patch
applicability, report-contract checks, and Git whitespace checks. Native
hook activation and named-agent execution remain unproven in this running SDK
session. No backend/frontend behavior was changed.

## Reflection draft for the learner

These are evidence-based observations drafted with AI assistance, not a claim
that the learner independently performed or understood the native exercise.

### What did review catch that QA structurally could not?

The baseline review refused Ship despite C1's passing tests: those application
tests do not establish native pre-write hook activation, final-diff coverage,
or human acceptance of untriaged dependency findings. These are review-gate
evidence/risk questions, not reservation-function assertions.

The planted predicate error is different: existing stock regression tests
also catch it. Applied in a disposable worktree and run, the backend suite
failed (`Feature2DefinitionOfDoneTest`: 1 failure, 2 errors;
`Feature2RestDefinitionOfDoneTest`: 1 failure) and the worktree was removed.
The static review demonstrated semantic reasoning, not a bug inherently
invisible to QA.

### If the first clean-code review found nothing, was the checklist too soft?

The baseline was not all-pass: S-1 failed and S-4 required a human decision.
No application defect was reported in that scoped review, which is not proof
that none exists. The synthetic input produced specific failures and No-Ship;
the checklist is not simply accepting green QA. A native plant/run/revert
demonstration is still needed before claiming full C2 completion.

### Which acceptance criterion came closest to superficial satisfaction?

DOD-17, atomic batch reservation. A loop and one final publication call look
atomic, but are insufficient if the stock predicate is wrong. With the
synthetic comparison reversal, stock 0 and quantity 1 reaches subtraction and
publication with availability -1. The reviewer must inspect validation
semantics as well as the publication boundary. This patch was never applied.

## Remaining work and human decisions

Follow the [native-host runbook](c2-validation.md) to prove blocked and benign
writes, explicitly invoke the named reviewer, and complete plant/review/revert
in a disposable checkout. Save redacted evidence and rerun review on the exact
final diff. Dependency findings need triage or explicit scoped human risk
acceptance; do not imply production readiness from a training exercise.
