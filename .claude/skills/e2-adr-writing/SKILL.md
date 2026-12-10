---
name: e2-adr-writing
description: Use when writing or revising modernization/target/adr-log.md in E2 Step 1. Append-only architecture decision records with status, forcing context, a one-sentence decision, consequences including what it forecloses, and a rejected alternative. Required headings and a self-check included.
---

# E2: the ADR log

Shared evidence rules: `.claude/skills/re-evidence-discipline/SKILL.md`. Used with `.claude/skills/e2-target-architecture/SKILL.md`.
An ADR that could not have gone the other way is not a decision record, it is a description. The consequences section is where the judgement shows.

## The log is append-only

- A rejected draft revises the **design**, not the record. A real reversal is a **new ADR that supersedes** the old one (`Supersedes: ADR-003`, and the old record gets `Status: Superseded by ADR-007`; that status line is the only edit permitted to an existing record).
- Numbers are sequential and never reused: `ADR-001`, `ADR-002`, and so on. The sequence is the audit trail.

## One ADR

```
Required headings (adr-log.md)
# ADR log
## ADR-001: <title that names the decision>
```

Under each `## ADR-nnn: <title>` heading, in this order, each on its own line or subsection:

| Field | Rule |
|---|---|
| `Status` | Proposed, Accepted, or Superseded by ADR-nnn. Agents write Proposed only; a person accepts at the gate (the runner records it). |
| `Affects` | the container or component names this decision touches, comma separated, **copied verbatim from `target-architecture.md` §4**. The checker matches these names. |
| `Context` | the facts that **force** the decision, each cited (`path:L` or an E1 document and section) or tagged `ASSUMPTION`. If the context merely restates the decision it is weak. |
| `Decision` | one unambiguous sentence in the active voice. |
| `Alternatives considered` | at least one **rejected** alternative and why. No alternative means nothing was decided. |
| `Consequences` | the benefits **and** what the decision **forecloses** or makes harder. A list of only benefits is weak. |
| `Classification` | `Target intention`, with the inputs it traces to (E1 fact, guideline or preference) named. |

## What to decide (minimum set for this system)

Container boundaries (what to split, what to keep together, evidenced by module edges), the technology for each container, how identity and the mock role model are replaced or kept, how reservation atomicity and idempotency are preserved, the data store choice and ownership, how the MCP server relates to the backend, how parity will be proved (the equivalence harness), and how each baseline security finding is handled. One ADR per decision.

## Cross-artifact consistency is a hard fail

The architecture document, the C4 views and the ADR log must agree. A component named differently across them is `INCORRECT`, not a note for later. Before reporting done, search the three files for every name in `Affects`.

## Self-check

- [ ] Every record has all seven fields; `Status` is Proposed (or Superseded for an old record).
- [ ] Every `Affects` name appears verbatim in `target-architecture.md` §4 and `c4-target-state.md`.
- [ ] Every ADR names a rejected alternative and at least one thing it forecloses.
- [ ] Every Context fact is cited or tagged ASSUMPTION; no invented figure.
- [ ] I appended, I did not edit an accepted record (other than its Status when superseding).
