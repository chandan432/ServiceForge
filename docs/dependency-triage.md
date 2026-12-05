# Dependency audit: facts for the S-4 human decision

**This page is not a risk acceptance.** The runner treats a risk acceptance as present
only if `pipeline/risk-acceptance.md` exists with a named `- **Accepted by:**` line and a
`- **Date:**` line. Nobody has signed one, so checklist item S-4 stays
**Needs Human Decision** and reviews stay **No-Ship**.

Source: `npm audit` run by the pipeline on 2026-12-03 (live registry data, so it will drift).

| Project | Scope | Critical | High | Moderate | Low | Total |
|---|---|---|---|---|---|---|
| frontend | all (incl. dev/build tooling) | 4 | 19 | 32 | 5 | 60 |
| frontend | runtime only (`--omit=dev`) | 0 | 4 | 4 | 0 | 8 |
| dispatcher-mcp | all and runtime | 0 | 1 | 0 | 0 | 1 |

The earlier run reports say "61 findings (4 critical)". That total mixes development
tooling with what ships. The split above is what the runner now reports.

## Runtime findings

| Package | Severity | Why | Fix offered |
|---|---|---|---|
| `@angular/core` (and `common`, `compiler`, `router`, `forms`, `animations`, `platform-browser*`) | high / moderate | Advisory: Angular i18n cross-site scripting. Frontend pins `^17.3.0`. | Upgrade to a newer major (`22.x` offered); breaking change |
| `zod` (dispatcher-mcp, direct) | high | Memory exhaustion when validating oversized constrained collections | `zod@4` (major); the MCP SDK range may constrain it |

## Questions the human has to answer (the runner cannot)

- Does the i18n advisory apply? Is the app using Angular i18n with untrusted content?
  (Mock data, no real users, training boilerplate.)
- Does the MCP server accept untrusted input large enough to trigger the zod issue?
  It is a local stdio server for a trusted host.
- Accept for the training baseline only, or upgrade first? An upgrade is a scope change
  (Angular major) and needs its own feature and decision record.

## To accept (human action)

Create `pipeline/risk-acceptance.md` yourself with at least:

```text
- **Accepted by:** <your name>
- **Date:** YYYY-MM-DD
- **Scope:** training baseline only, not production
- **Findings accepted:** <the rows above you are accepting, with the reason>
```

Rerun the review (`--rerun review`) afterwards. Accepting S-4 alone does not make a
review Ship while S-1, D-1 or D-3 are open.
