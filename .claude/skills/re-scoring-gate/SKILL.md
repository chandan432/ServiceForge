---
name: re-scoring-gate
description: Use when orchestrating or validating a score-gated reverse-engineering producer. The E1 rubric, the gate, the revise-versus-reject band, loop caps, stagnation escalation, and why the orchestrator re-parses every dimension itself.
---

# The E1 score gate

Follow `re-evidence-discipline` for the validator's RESULT line format; the schema is in `modernization/README.md`.

## Dimensions and weights
`source-code-accuracy` 35 (the largest: claims match the cited lines), `format-compliance` 25 (required headings, citation format, markers), `completeness` 25 (nothing real left out, checked against the graph and inventory), `diagram-quality` 15 (diagrams exist, are traceable and consistent; `not-applicable` when the artifact has none, then the other weights renormalise). The score is the weighted sum, 0-100.

## The gate
**Approved** only when the score is at least 95, **no dimension is below 90**, and there is **no critical finding**. Within 5 points below the score threshold, or one dimension between 85 and 89 with nothing critical, the verdict is **REVISE** (a revision, not a rejection). Anything else is **REJECTED**. One critical finding beats a perfect score: any `INVENTED` (no basis in the codebase), `INCORRECT` (contradicted by the source it cites) or `MISSING` (a real capability left undocumented) rejects at any score.

## Findings
Tag every finding `fixable: agent` (a producer can resolve it from the source) or `fixable: human` (needs a decision, an unavailable input, or a measurement). A finding without a citation or a failed search is not a finding. A validator opens the cited lines itself; it does not review the producer's reasoning.

## The loop (orchestrator)
1. Producer writes; the orchestrator checks the declared output paths exist and are non-empty (a missing file costs one iteration and re-dispatches). 2. Validator scores. 3. **The orchestrator re-parses every dimension and every finding itself and applies the gate arithmetic; the validator's own `verdict` is advisory.** 4. On REVISE or REJECTED, re-dispatch the producer in revision mode with only the validator's Required Fixes. 5. Append a status line after every step.
**Caps:** 10 rounds in the early phases (Scan to Specify), 6 in the later ones (Document). **Stagnation:** three rounds with a non-improving score, or the same finding id surviving three rounds, escalates straight away instead of burning the cap. Any `fixable: human` critical finding also escalates at once. An escalation stops the loop, writes the best-effort result with its open findings attached, and waits for a person.

## Checks a script can make, so nobody has to read harder
Required headings present (from each skill's "Required headings" block), cite-check clean, files non-empty, entry points all mapped, every locked file's hash unchanged.

## Self-check (validator)
1. Did I open at least the required number of cited lines myself? 2. Is every finding cited or a recorded failed search? 3. Did I end with exactly one RESULT line whose arithmetic I computed? 4. Did I avoid writing anything but the report?
