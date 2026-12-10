---
name: re-c4-as-is
description: Use for Phase 4 (Document) of reverse engineering when writing one of the nine as-is C4 architecture sections. Defines what each section must contain, Mermaid diagram rules with traceability tables, cross-section naming consistency and the per-section review loop.
---

# Phase 4: the as-is C4 architecture (nine sections)

Follow `re-evidence-discipline`. You write **one section per invocation**, given its number. Output folder `modernization/document/c4-as-is/`. Read the locked/approved inputs under `scan/`, `analyse/`, `specify/` and the other sections already written; do not re-scan code to re-derive what a phase already established, except to cite a line.

## Step 0
Run `node scripts/re/graph-query.mjs stats` and `coupling`; read `analyse/code-graph-raw.md`, `scan/dependency-map-raw.md`, `scan/cve-sast-secrets-report-raw.md`. Read neighbouring sections so names stay identical.

## The sections

| File | Section | Must contain |
|---|---|---|
| `00-index.md` | Index | Section list with one-line summary and status; the glossary of component names used everywhere (name, kind, source) |
| `01-business.md` | Business | Capabilities (from `functional-requirements.md`), actors, business rules that shape the architecture |
| `02-context.md` | System context (C4 L1) | Actors, the system boundary, external systems the code calls (HTTP, MCP clients), what is out of scope |
| `03-containers.md` | Containers (C4 L2) | Each deployable unit (backend, frontend, MCP server), technology, owned data, protocols between them |
| `04-components.md` | Components (C4 L3) | Packages and classes per container, responsibilities, DI wiring, with the build/lint/test commands that exist (cited from manifests) |
| `05-tech-stack.md` | Technology | Languages, frameworks, versions pinned (cited to manifests and locks) |
| `06-security.md` | Security | Findings from the scan carried forward unchanged (CVEs, SAST, secrets, identity handling), authentication and authorisation as implemented |
| `07-data.md` | Data | Entities, stores (in-memory here), consistency boundaries, PII flows from `compliance-map.md` |
| `08-cicd.md` | CI/CD | Build and test pipeline as it exists at the checkpoint; if the subject has none, say `Not found in source code` with searches attempted |
| `09-cross-cutting.md` | Cross-cutting | Error handling, logging, validation, concurrency, configuration, observability |

Every section starts `# <number> <title>`, then `Status: draft` (never `approved`) and carries `## Summary`, the body, `## Traceability` and `## Open questions`. A section that has nothing for a topic says so with the search evidence; it never pads.

## Diagram rules
Use Mermaid (`C4Context`, `C4Container`, `C4Component` or plain `flowchart`). Names in a diagram are exactly the names in `00-index.md`. **Every diagram is followed by a traceability table** `| Element | Source | Evidence |`: each box and each arrow gets a source row (`path:Lstart-Lend`) or the marker `NEEDS-EVIDENCE`. An element with no row is invented and will be rejected. Label graph-derived arrows with their confidence (EXTRACTED, INFERRED, AMBIGUOUS).

## Consistency
A component named differently in two sections is an INCORRECT finding. Sections must agree on container names, component names, technology versions and data store names. If you must differ, you are wrong or the index is.

## Review loop
`arch-reviewer` verifies 10 or more claims per section by opening cited lines. Expect the first draft to be rejected for unsupported claims. In revision mode read only `## Required Fixes`, make the smallest edit that resolves each finding, and re-verify the changed claims against source.

```
Required headings (every section 01-09)
## Summary
## Traceability
## Open questions
```
```
Required headings (00-index.md)
## Sections
## Component glossary
```

## Self-check before reporting done
1. The file exists, is non-empty and starts with the required heading and `Status: draft`.
2. Every diagram is followed by a traceability table with no uncited element.
3. `node scripts/re/cite-check.mjs <your file>` reports zero invalid citations.
4. Names match `00-index.md` and the neighbouring sections.
5. Scan findings are carried forward neutrally and completely, not softened.
