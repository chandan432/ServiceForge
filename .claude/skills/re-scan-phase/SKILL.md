---
name: re-scan-phase
description: Use for Phase 1 (Scan) of reverse engineering. Turn the deterministic raw scan files into the six enriched scan documents - source inventory, technology context, dependency map, CVE/SAST/secrets report, NFR baseline and compliance map - with required headings and a self-check.
---

# Phase 1 - Scan: facts established before anyone reasons

Load `re-evidence-discipline` first. Everything here is mechanical first; the agent adds meaning, never numbers it did not get from a tool.

## Step 0 - run the tools (mandatory, before any analysis)

```
node scripts/re/census.mjs && node scripts/re/deps.mjs && node scripts/re/security.mjs
```
Read `modernization/scan/source-inventory-raw.md`, `dependency-map-raw.md`, `cve-sast-secrets-report-raw.md` (and `.json` siblings). The graph tools belong to Phase 2.

## Step 1 - write the six enriched documents in `modernization/scan/`

Each starts with `# <Title>` and a `Status:` line (`draft`; the runner locks the NFR baseline and compliance map after the gate).

```
Required headings (source-inventory.md)
## Scope
## Inventory by language and kind
## Production source denominator
## Outside the reverse-engineering scope
```
```
Required headings (technology-context.md)
## Detected stacks
## Repository shape
## Components
## Adapter chosen
## Detection status
```
`Detection status`: one row per stack with `confirmed`, `partial` or `unknown` and the file:line that decided it. Stacks to look for: Spring Boot (`backend/pom.xml`), Angular (`frontend/package.json`), the Node MCP server (`dispatcher-mcp/package.json`).

```
Required headings (dependency-map.md)
## Ecosystems
## Declared dependencies
## Pinned versions
## Observations
```
A package name alone is a lead: every row cites the manifest line. Say which BOM-managed Maven versions could not be resolved.

```
Required headings (cve-sast-secrets-report.md)
## Dependency CVEs
## SAST findings
## Secrets
## PII patterns
## Not Scanned
```
Every finding carries its scanner (`npm-audit` or `regex-fallback`). Keep severity counts identical to the raw report. Distinguish a confirmed CVE from a pattern match. `Not Scanned` copies the raw list and adds anything you could not cover.

```
Required headings (nfr-baseline.md)
## Method
## Measured targets
## NEEDS-EVIDENCE
## Observed characteristics
```
Only a value found in the repository is a target (a timeout, a limit, a hold duration, a validation bound), cited `path:L`. Everything else (latency, availability, throughput, RPO/RTO) goes under `NEEDS-EVIDENCE` with the search you ran. Never fabricate a number. Give every row, including each NEEDS-EVIDENCE row, an id `NFR-01`, `NFR-02`, ... so the target design can budget every one of them by id.

```
Required headings (compliance-map.md)
## Method
## PII fields
## Flows
## Regulated data not found
```
For every PII field the scanner and the graph reveal, give the full path **capture -> storage -> transmission** as a table: field, capture point (UI or API entry, cited), storage (store class and line, or `in-memory only`), transmission (response, logs, MCP output, cited), exposed to which caller. Give every flow an id `PII-01`, `PII-02`, ... so the target design can isolate every one by id. If the map is empty, say so and show the searches. Start from the `PII` findings in the raw report and follow each identifier through `modernization/analyse/code-graph-raw.md` when it exists.

## Self-check before reporting done

1. All six files exist, are non-empty, contain every required heading above.
2. Run `node scripts/re/cite-check.mjs modernization/scan/*.md` - zero invalid citations (needs a shell; otherwise re-open ten citations yourself).
3. Counts (files, lines, findings, dependencies) match the raw files exactly.
4. No invented number anywhere; every gap is `NEEDS-EVIDENCE` or `Not found in source code`.
5. No secret value printed.
End with one line: `inventory: 6 documents written, <n> citations, <n> NEEDS-EVIDENCE, <n> Not Scanned`.
