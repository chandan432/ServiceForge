# Capability: delivery gates and operability (stories S-16 to S-20)

Target-only scenarios for T-AC-1, T-AC-4 to T-AC-8. They have no legacy behaviour to match (the legacy has no lint, test script, Dockerfile, logger or health endpoint, `modernization/document/c4-as-is/04-components.md` and `09-cross-cutting.md`), so the parity anchor names the E1 gap or baseline entry the scenario protects. Classification: [Target intention].

## Scenarios

| Id | Given / When / Then | ACs covered | Parity anchor (E1 entry and probe ported) |
|---|---|---|---|
| DG-01 | Given a seeded high advisory in a test dependency, a planted secret pattern and a known SAST pattern, when the CI gate steps run, then each fails the build; a clean tree passes. | T-AC-1 | E1 scan report (67 npm advisories, Maven not scanned); no baseline entry |
| DG-02 | Given each container's Dockerfile, when it is built with no host-specific argument, then the image builds, `Frontend SPA` serves `index.html` for a direct visit to a deep path, and it does not proxy `/api`. | T-AC-4 | none (no legacy Dockerfile); protects ADR-012 |
| DG-03 | Given `npm --prefix frontend run lint` and `test` and the same for `dispatcher-mcp`, when run, then both succeed and the tests include the ported baseline #41 to #49. | T-AC-5 | baseline #41 to #49 (the legacy suites had no npm test script) |
| DG-04 | Given the full harness, when the 49 baseline behaviours and the contract replay run against the target, then 49 pass and every replay difference is zero or recorded with a reason, and open NEEDS-EVIDENCE values are listed with their measurement. | T-AC-6 | baseline #1 to #49 (all rows) |
| DG-05 | Given a running backend, when the health path outside `/api` is called and a booking is made with log capture on, then health reports liveness only and each request log line has method, path, status and a correlation id and no body. | T-AC-7 | none (no legacy logger, NFR-15); compliance-map "Logging" |
| DG-06 | Given any backend response, when headers are read, then the security response headers chosen at build time are present and no `/api` body differs from the replay of the legacy. | T-AC-8 | none; the header set is NEEDS-EVIDENCE |
