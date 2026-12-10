---
name: re-dead-code
description: Use for the dead-code step of Phase 2 in reverse engineering. Decide which unreached nodes are real exclusions by applying the four false-positive checks to the reachability candidates, publish the false positives too, and write dead-code-analysis.md. Exclusion is never deletion.
---

# Dead code - reachability, not intuition

Load `re-evidence-discipline` first. Input: `modernization/analyse/dead-code-candidates-raw.md` (made by `node scripts/re/dead-code.mjs` from the graph and the entry points).

## Method

1. **Find** candidates by reachability from every entry point. Classify each as `unreachable`, `deprecated` (`@Deprecated`) or `superseded` (a same-named overload or successor is the one that production calls). An unverified candidate is a risk, not a finding.
2. **Verify every row** whose verdict is `CANDIDATE` or `TEST-ONLY` by opening the cited source and the call sites (use `Grep` for the identifier in `backend/src/main`, `frontend/src`, `dispatcher-mcp/src`, then the test sources). Do not trust the raw verdict.
3. **Apply all four false-positive checks to every excluded entry:**
   - *Dynamic dispatch* - reflection, factories, lookups, or an `AMBIGUOUS` edge that may reach it.
   - *Config-driven or framework-invoked* - Spring stereotypes and handlers, Jackson (de)serialisation of DTOs and records, Angular lifecycle hooks and bindings, `application.properties`.
   - *Test-only* - reachable solely from the test suite; production-unreachable code still decides scope.
   - *Called from outside* - public endpoints, MCP tools and resources, anything an external client can invoke.
4. **Publish the false positives too** (the 25 or so framework and DTO members) in their own table with the check that cleared them, so the call stays reviewable.
5. **Exclusion is not deletion.** Nothing is removed from the legacy source tree. Each exclusion entry carries its reason and evidence.
6. **It runs before scope:** the extraction phase excludes these entries from the feature catalog, so say clearly what the catalog must not cover.

```
Required headings (dead-code-analysis.md)
## Reachability summary
## Exclusion list
## Test-only code
## False positives
## Verification log
```
- `Reachability summary`: reached / total nodes and the entry-point kinds, matching the raw file.
- `Exclusion list`: table of node | classification | reason | evidence (`path:L`) | the four checks. It may be empty; if so say `No node survived verification as dead` and show the searches.
- `Test-only code`: production-unreachable code that tests still use, with a scope recommendation (keep out of catalog or keep as a test seam).
- `False positives`: every row of the raw false-positive set, grouped, with the check that cleared it.
- `Verification log`: for each `CANDIDATE` and `TEST-ONLY` row, what you opened and what you concluded.

## Self-check

Every raw `CANDIDATE` and `TEST-ONLY` row appears in the verification log; every exclusion has a reason; the false-positive count equals the raw file's; `node scripts/re/cite-check.mjs modernization/analyse/dead-code-analysis.md` is clean.
End with one line: `dead-code: <n> excluded, <n> test-only, <n> false positives published`.
