---
name: re-domain-analysis
description: Use for Phase 2 (Analyse) of reverse engineering. Extract the domain model from the code graph and source - entities, aggregates by transaction boundary, bounded contexts with a context map, business rules read from branches, a glossary - and enrich the raw code graph. Required headings and a self-check included.
---

# Phase 2 - Analyse: extracting a domain from a codebase

Load `re-evidence-discipline` first. This is the first place an LLM does real interpretive work, so it is the first score-gated phase.

## Step 0 - run the tools (mandatory)

```
node scripts/re/graph.mjs && node scripts/re/dead-code.mjs && node scripts/re/coverage-map.mjs
```
Read `modernization/analyse/code-graph-raw.md` (declare the evidence tier it states) and query it with `node scripts/re/graph-query.mjs neighbours|callers|path|coupling|god-nodes <name>` when you have a shell. Phase 1 documents in `modernization/scan/` are inputs.

## Step 1 - extract, then write in `modernization/analyse/`

```
Required headings (domain-model.md)
## Entities
## Aggregates
## Value objects and DTOs
## Enumerations
```
- **Entities:** every persistence-like entity (here: model classes and the in-memory store state). For each: every field, its type, nullability, default or initial value, and the declaration cited `path:Lstart-Lend`. A field you cannot cite is a missing field and caps accuracy at 60 in validation.
- **Aggregates:** boundaries are **transaction and consistency boundaries, not folders**. Cite the code that takes the lock or publishes the state (for example a `synchronized` block or a single-assignment publish), and the invariants it protects.
- DTOs, records and enums get their own sections; do not mix them with entities.

```
Required headings (bounded-contexts/<context>.md, one file per context)
## Responsibility
## Owned types and data
## Public surface
## Dependencies on other contexts
```
Name a context only when the modules and state it owns are distinct in the graph (module edges). Cite what it owns.

```
Required headings (context-map.md)
## Contexts
## Relationships
## Shared kernel and leaks
```
```
Required headings (business-rules.md)
## Rules
## Rules read from names, not branches
```
Each rule: ID `BR-n`, the rule in business language, the **specific branch** that enforces it (`path:Lstart-Lend`), the error it produces. If you can only infer a rule from an identifier, list it under `Rules read from names, not branches` with `INFERRED` and do not count it as confirmed.

```
Required headings (domain-glossary.md)
## Terms
```
Table: business term | code identifier(s) | where each appears (`path:L`). Both names are required.

```
Required headings (code-graph.md)
## Evidence tier
## Entry points
## Modules and coupling
## Edges I would defend as fact
## Terminal Boundaries
## Unresolved Dispatch Points
## Confidence summary
```
Enrich `code-graph-raw.md`, do not replace it: keep the declared tier, copy the Terminal Boundaries and every Unresolved Dispatch Point, report EXTRACTED / INFERRED / AMBIGUOUS counts exactly, and state which edge kinds you would defend as fact and which you would not.

Dead-code work is in the `re-dead-code` skill and writes `dead-code-analysis.md`.

## Self-check before reporting done

1. Every declared file exists, is non-empty, has every required heading.
2. `node scripts/re/cite-check.mjs modernization/analyse/*.md modernization/analyse/bounded-contexts/*.md` reports zero invalid citations.
3. Every entity from `code-graph-raw.md` types of kind class/record in `model` and `dto` packages appears; none is invented.
4. Open ten of your own citations (more than 30% of entities) and confirm the line says what you claim.
5. Each rule cites a branch, not a name.
End with one line: `analysis: <n> entities, <n> contexts, <n> rules, <n> glossary terms, <n> citations`.
